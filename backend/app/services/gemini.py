import logging
import re

import httpx2
from google import genai
from google.genai import errors, types

from ..config import Settings
from ..schemas.extraction import GeminiExtraction, ScopeExtraction
from .prompts import ANALYSIS_DEPTH_INSTRUCTIONS, PROJECT_TYPE_INSTRUCTION, SCOPE_INSTRUCTION, SYSTEM_INSTRUCTION, build_extraction_input
from .providers import ExtractionError, provider_http_error, provider_network_error, provider_timeout, validate_conversation

logger = logging.getLogger(__name__)
_JSON_FENCE = re.compile(r"^\s*```(?:json\b)?\s*(.*?)\s*```\s*$", re.DOTALL | re.IGNORECASE)


def _unwrap_json_fence(text: str) -> str:
    match = _JSON_FENCE.fullmatch(text)
    return match.group(1) if match else text


def _read_extraction(response: types.GenerateContentResponse, schema=GeminiExtraction) -> GeminiExtraction:
    if not response.candidates or len(response.candidates) != 1:
        raise ValueError("Expected one candidate")
    candidate = response.candidates[0]
    if candidate.finish_reason != types.FinishReason.STOP or not candidate.content:
        raise ValueError("Incomplete or blocked response")
    parts = [part for part in candidate.content.parts or [] if not part.thought]
    if not parts or any(part.text is None or part.function_call is not None for part in parts):
        raise ValueError("Expected JSON text")
    return schema.model_validate_json(_unwrap_json_fence("".join(part.text for part in parts)))


def extract_requirements(
    source: str, settings: Settings, *, scope_context: dict | None = None, project_type: str | None = None,
    analysis_depth: str = "quick",
) -> GeminiExtraction:
    validate_conversation(source, settings)
    schema = ScopeExtraction if scope_context is not None else GeminiExtraction
    instruction = SYSTEM_INSTRUCTION + (SCOPE_INSTRUCTION if scope_context is not None else "")
    if project_type is not None:
        instruction += PROJECT_TYPE_INSTRUCTION
    instruction += ANALYSIS_DEPTH_INSTRUCTIONS[analysis_depth]
    return generate_structured(build_extraction_input(source, scope_context, project_type), instruction, schema, settings)


def generate_structured(payload, instruction, schema, settings):
    key = settings.gemini_api_key
    model = settings.gemini_model.strip()
    if not key or not key.get_secret_value().strip() or not model:
        logger.warning("Gemini configuration unavailable: schema=%s missing=%s",
                       schema.__name__, "api_key" if not key or not key.get_secret_value().strip() else "model")
        raise ExtractionError(503, "Gemini extraction is not configured.", reason="not_configured")

    options = types.HttpOptions(
        timeout=max(1, int(settings.gemini_timeout_seconds * 1000)),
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
                contents=payload,
                config=types.GenerateContentConfig(
                    system_instruction=instruction,
                    thinking_config=thinking,
                    response_mime_type="application/json",
                    response_json_schema=schema.model_json_schema(),
                    automatic_function_calling=types.AutomaticFunctionCallingConfig(disable=True),
                ),
            )
        return _read_extraction(response, schema)
    except (httpx2.TimeoutException, TimeoutError):
        logger.warning("Gemini timed out: schema=%s model=%s", schema.__name__, model)
        raise provider_timeout("Gemini") from None
    except errors.APIError as exc:
        status = exc.status if exc.status in (
            "RESOURCE_EXHAUSTED", "UNAVAILABLE", "DEADLINE_EXCEEDED", "PERMISSION_DENIED",
            "UNAUTHENTICATED", "INVALID_ARGUMENT", "INTERNAL", "NOT_FOUND",
        ) else None
        failure = provider_http_error("Gemini", exc.code, quota=status == "RESOURCE_EXHAUSTED")
        logger.warning(
            "Gemini API error: code=%s status=%s reason=%s schema=%s model=%s",
            exc.code, status or "unknown", failure.reason, schema.__name__, model,
        )
        raise failure from None
    except httpx2.RequestError as exc:
        logger.warning("Gemini transport error: schema=%s model=%s error=%s", schema.__name__, model, type(exc).__name__)
        raise provider_network_error("Gemini") from None
    # Malformed envelopes can fail in the SDK before local Pydantic validation.
    except (ValueError, TypeError) as exc:
        logger.warning("Gemini invalid response: schema=%s model=%s error=%s", schema.__name__, model, type(exc).__name__)
        raise ExtractionError(502, "Gemini returned an invalid or incomplete extraction.") from None
