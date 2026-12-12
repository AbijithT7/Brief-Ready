import re

import httpx
from adaption import (
    Adaption,
    AdaptionError,
    APIConnectionError,
    APIResponseValidationError,
    APIStatusError,
    APITimeoutError,
)
from adaption.types.response import Response

from ..config import Settings
from ..schemas.extraction import GeminiExtraction
from .prompts import build_extraction_input, build_json_only_instructions
from .providers import ExtractionError, validate_conversation


_JSON_FENCE = re.compile(r"^\s*```(?:json\b)?\s*(.*?)\s*```\s*$", re.DOTALL | re.IGNORECASE)


def _unwrap_json_fence(text: str) -> str:
    match = _JSON_FENCE.fullmatch(text)
    return match.group(1) if match else text


def _read_extraction(response: Response) -> GeminiExtraction:
    if not isinstance(response, Response):
        raise ValueError("Expected Adaption response object")
    if response.status != "completed" or response.error is not None:
        raise ValueError("Incomplete or failed response")
    for item in response.output:
        if item.type not in {"message", "reasoning"}:
            raise ValueError("Unexpected non-message output item")
        if item.content:
            for part in item.content:
                if part.type == "refusal" or part.refusal is not None:
                    raise ValueError("Model refused extraction")
    text = response.output_text
    if not isinstance(text, str) or not text.strip():
        raise ValueError("Expected JSON text")
    return GeminiExtraction.model_validate_json(_unwrap_json_fence(text))


def extract_requirements(source: str, settings: Settings) -> GeminiExtraction:
    """Extract structured project requirements via the Adaption Responses API."""
    validate_conversation(source, settings)
    key = settings.adaption_api_key
    model = settings.adaption_model.strip()
    if not key or not key.get_secret_value().strip() or not model:
        raise ExtractionError(503, "Adaption extraction is not configured.")

    try:
        with Adaption(
            api_key=key.get_secret_value().strip(),
            timeout=float(settings.adaption_timeout_seconds),
            max_retries=0,
        ) as client:
            # The Adaption Responses API (adaption==0.21.0) does not expose a native
            # response_format/JSON-schema parameter, so strict JSON-only instructions
            # are appended and the response is validated locally with Pydantic.
            response = client.responses.create(
                model=model,
                instructions=build_json_only_instructions(),
                input=build_extraction_input(source),
                store=False,
            )
        return _read_extraction(response)
    except (APITimeoutError, httpx.TimeoutException, TimeoutError):
        raise ExtractionError(504, "Adaption extraction timed out.") from None
    except APIStatusError as exc:
        if exc.status_code in (408, 504):
            raise ExtractionError(504, "Adaption extraction timed out.") from None
        if exc.status_code in (429, 503):
            raise ExtractionError(503, "Adaption extraction is temporarily unavailable.") from None
        raise ExtractionError(502, "Adaption could not complete the extraction.") from None
    except (APIConnectionError, httpx.RequestError):
        raise ExtractionError(503, "Adaption extraction is temporarily unavailable.") from None
    except (APIResponseValidationError, AdaptionError):
        raise ExtractionError(502, "Adaption could not complete the extraction.") from None
    except (ValueError, TypeError):
        raise ExtractionError(502, "Adaption returned an invalid or incomplete extraction.") from None
