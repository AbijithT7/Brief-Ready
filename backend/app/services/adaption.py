import logging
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
from ..schemas.extraction import GeminiExtraction, ScopeExtraction
from .prompts import (
    ANALYSIS_DEPTH_INSTRUCTIONS,
    PROJECT_TYPE_INSTRUCTION, SCOPE_INSTRUCTION, SYSTEM_INSTRUCTION, build_extraction_input, build_json_only_instructions,
)
from .providers import ExtractionError, provider_http_error, provider_network_error, provider_timeout, validate_conversation


_JSON_FENCE = re.compile(r"^\s*```(?:json\b)?\s*(.*?)\s*```\s*$", re.DOTALL | re.IGNORECASE)
logger = logging.getLogger(__name__)


def _unwrap_json_fence(text: str) -> str:
    match = _JSON_FENCE.fullmatch(text)
    return match.group(1) if match else text


def _read_extraction(response: Response, schema=GeminiExtraction) -> GeminiExtraction:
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
    return schema.model_validate_json(_unwrap_json_fence(text))


def extract_requirements(
    source: str, settings: Settings, *, scope_context: dict | None = None, project_type: str | None = None,
    analysis_depth: str = "quick",
) -> GeminiExtraction:
    """Extract structured project requirements via the Adaption Responses API."""
    validate_conversation(source, settings)
    schema = ScopeExtraction if scope_context is not None else GeminiExtraction
    instruction = SYSTEM_INSTRUCTION + (SCOPE_INSTRUCTION if scope_context is not None else "")
    if project_type is not None:
        instruction += PROJECT_TYPE_INSTRUCTION
    instruction += ANALYSIS_DEPTH_INSTRUCTIONS[analysis_depth]
    return generate_structured(build_extraction_input(source, scope_context, project_type), instruction, schema, settings)


def generate_structured(payload, instruction, schema, settings):
    key = settings.adaption_api_key
    model = settings.adaption_model.strip()
    if not key or not key.get_secret_value().strip() or not model:
        raise ExtractionError(503, "Adaption extraction is not configured.", reason="not_configured")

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
                instructions=build_json_only_instructions(
                    schema.model_json_schema(), instruction=instruction,
                ),
                input=payload,
                store=False,
            )
        return _read_extraction(response, schema)
    except (APITimeoutError, httpx.TimeoutException, TimeoutError):
        logger.warning("Adaption timed out: schema=%s model=%s", schema.__name__, model)
        raise provider_timeout("Adaption") from None
    except APIStatusError as exc:
        logger.warning("Adaption API status error: status=%s schema=%s model=%s", exc.status_code, schema.__name__, model)
        raise provider_http_error("Adaption", exc.status_code, quota=exc.status_code == 402) from None
    except (APIConnectionError, httpx.RequestError) as exc:
        logger.warning("Adaption transport error: schema=%s model=%s error=%s", schema.__name__, model, type(exc).__name__)
        raise provider_network_error("Adaption") from None
    except (APIResponseValidationError, AdaptionError) as exc:
        logger.warning("Adaption client error: schema=%s model=%s error=%s", schema.__name__, model, type(exc).__name__)
        raise ExtractionError(502, "Adaption could not complete the extraction.") from None
    except (ValueError, TypeError) as exc:
        logger.warning("Adaption invalid response: schema=%s model=%s error=%s", schema.__name__, model, type(exc).__name__)
        raise ExtractionError(502, "Adaption returned an invalid or incomplete extraction.") from None
