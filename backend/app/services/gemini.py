import re

import httpx2
from google import genai
from google.genai import errors, types

from ..config import Settings
from ..schemas.extraction import GeminiExtraction
from .prompts import SYSTEM_INSTRUCTION, build_extraction_input
from .providers import ExtractionError, validate_conversation


def _read_extraction(response: types.GenerateContentResponse) -> GeminiExtraction:
    if not response.candidates or len(response.candidates) != 1:
        raise ValueError("Expected one candidate")
    candidate = response.candidates[0]
    if candidate.finish_reason != types.FinishReason.STOP or not candidate.content:
        raise ValueError("Incomplete or blocked response")
    parts = [part for part in candidate.content.parts or [] if not part.thought]
    if not parts or any(part.text is None or part.function_call is not None for part in parts):
        raise ValueError("Expected JSON text")
    return GeminiExtraction.model_validate_json("".join(part.text for part in parts))


def extract_requirements(source: str, settings: Settings) -> GeminiExtraction:
    validate_conversation(source, settings)
    key = settings.gemini_api_key
    model = settings.gemini_model.strip()
    if not key or not key.get_secret_value().strip() or not model:
        raise ExtractionError(503, "Gemini extraction is not configured.")

    options = types.HttpOptions(
        timeout=settings.gemini_timeout_seconds * 1000,
        retry_options=types.HttpRetryOptions(attempts=1),
    )
    # Flash 3 supports a low thinking level for bounded extraction tasks.
    # Other configured model families retain their supported defaults.
    thinking = None
    if re.fullmatch(r"(?:models/)?gemini-3(?:\.\d+)?-flash(?:-.*)?", model):
        thinking = types.ThinkingConfig(thinking_level=types.ThinkingLevel.LOW)
    try:
        with genai.Client(
            enterprise=False, api_key=key.get_secret_value().strip(), http_options=options
        ) as client:
            response = client.models.generate_content(
                model=model,
                contents=build_extraction_input(source),
                config=types.GenerateContentConfig(
                    system_instruction=SYSTEM_INSTRUCTION,
                    thinking_config=thinking,
                    response_mime_type="application/json",
                    response_json_schema=GeminiExtraction.model_json_schema(),
                    automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
                ),
            )
        return _read_extraction(response)
    except (httpx2.TimeoutException, TimeoutError):
        raise ExtractionError(504, "Gemini extraction timed out.") from None
    except errors.APIError as exc:
        if exc.code in (408, 504):
            raise ExtractionError(504, "Gemini extraction timed out.") from None
        if exc.code in (429, 503):
            raise ExtractionError(503, "Gemini extraction is temporarily unavailable.") from None
        raise ExtractionError(502, "Gemini could not complete the extraction.") from None
    except httpx2.RequestError:
        raise ExtractionError(503, "Gemini extraction is temporarily unavailable.") from None
    # Malformed envelopes can fail in the SDK before local Pydantic validation.
    except (ValueError, TypeError):
        raise ExtractionError(502, "Gemini returned an invalid or incomplete extraction.") from None
