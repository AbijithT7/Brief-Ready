"""Provider-agnostic extraction dispatch and shared error type."""

import logging
from time import monotonic, sleep

from ..config import Settings
from ..schemas.extraction import GeminiExtraction

logger = logging.getLogger(__name__)


class ExtractionError(Exception):
    """Error raised when an AI extraction provider fails or returns invalid output."""

    def __init__(self, status_code: int, detail: str, *, retryable: bool = False, reason: str = "invalid_response"):
        super().__init__(detail)
        self.status_code = status_code
        self.retryable = retryable
        self.reason = reason


def provider_timeout(provider: str) -> ExtractionError:
    return ExtractionError(504, f"{provider} did not respond in time. Please try again.",
                           retryable=True, reason="timeout")


def provider_network_error(provider: str) -> ExtractionError:
    return ExtractionError(503, f"A network error prevented reaching {provider}. Please try again.",
                           retryable=True, reason="network")


def provider_http_error(provider: str, status: int | None, *, quota: bool = False) -> ExtractionError:
    if status == 429 or quota:
        return ExtractionError(429, f"{provider}'s rate limit or quota was reached. Please try again later.",
                               reason="rate_limit")
    if status in (408, 504):
        return provider_timeout(provider)
    if status is not None and 500 <= status <= 599:
        return ExtractionError(503, f"{provider} is temporarily unavailable. Please try again later.",
                               retryable=status in (500, 502, 503, 529), reason="outage")
    return ExtractionError(502, f"{provider} could not complete the extraction.", reason="upstream_rejected")


def _configured(settings, provider):
    key = getattr(settings, f"{provider}_api_key")
    return bool(key and key.get_secret_value().strip() and getattr(settings, f"{provider}_model").strip())


def validate_conversation(source: str, settings: Settings) -> None:
    if not source.strip():
        raise ExtractionError(422, "Conversation cannot be empty or whitespace-only.")
    if len(source) > settings.max_conversation_length:
        raise ExtractionError(
            422,
            "Conversation exceeds the maximum length of "
            f"{settings.max_conversation_length} characters.",
        )


def _extract_once(provider: str, source: str, settings: Settings, **context) -> GeminiExtraction:
    if provider == "gemini":
        from .gemini import extract_requirements as extract_with_gemini

        return extract_with_gemini(source, settings, **context)
    if provider == "adaption":
        from .adaption import extract_requirements as extract_with_adaption

        return extract_with_adaption(source, settings, **context)
    raise ExtractionError(503, "Extraction provider is not configured or supported.")


def extract_requirements(
    source: str, settings: Settings, *, scope_context: dict | None = None, project_type: str | None = None,
    analysis_depth: str = "quick",
) -> GeminiExtraction:
    validate_conversation(source, settings)
    context = {} if scope_context is None else {"scope_context": scope_context}
    if project_type is not None:
        context["project_type"] = project_type
    if analysis_depth != "quick":
        context["analysis_depth"] = analysis_depth
    return _run(settings, lambda provider, config: _extract_once(provider, source, config, **context))


def generate_structured(payload, instruction, schema, settings):
    def generate(provider, config):
        if provider == "gemini":
            from .gemini import generate_structured as complete
        else:
            from .adaption import generate_structured as complete
        return complete(payload, instruction, schema, config)

    return _run(settings, generate)


def _run(settings, operation):
    """Try the primary provider and optionally fail over within a shared request budget."""
    primary = settings.extraction_provider
    if primary not in {"gemini", "adaption"}:
        raise ExtractionError(503, "Extraction provider is not configured or supported.")
    fallback = settings.extraction_fallback_provider
    use_fallback = fallback and fallback != primary and _configured(settings, fallback)
    providers = [primary, fallback] if use_fallback else [primary]
    budget = settings.extraction_total_timeout_seconds
    deadline = monotonic() + budget
    # Leave the fallback a chance even if primary requests consume their full timeouts.
    reserve = min(getattr(settings, f"{fallback}_timeout_seconds"), budget / 3) if use_fallback else 0
    last_error = None
    for provider in providers:
        timeout_field = f"{provider}_timeout_seconds"
        attempt_deadline = deadline - reserve if provider == primary else deadline
        if provider != primary:
            logger.warning("Provider fallback: from=%s to=%s reason=%s", primary, provider,
                           last_error.reason if last_error else "timeout")
        for attempt in range(settings.extraction_retries + 1):
            remaining = attempt_deadline - monotonic()
            if remaining < 0.001:
                break
            if attempt:
                remaining /= settings.extraction_retries + 1 - attempt
            timeout = min(getattr(settings, timeout_field), remaining)
            attempt_settings = settings.model_copy(update={timeout_field: timeout})
            try:
                draft = operation(provider, attempt_settings)
            except ExtractionError as exc:
                if exc.status_code not in {429, 502, 503, 504}:
                    raise
                if last_error is None or exc.reason != "not_configured":
                    last_error = exc
                delay = 0.25 * (2 ** attempt)
                if (exc.status_code == 429 or not exc.retryable or attempt >= settings.extraction_retries
                        or monotonic() + delay >= attempt_deadline):
                    logger.warning("Provider stopped: provider=%s reason=%s attempt=%s status=%s",
                                   provider, exc.reason, attempt + 1, exc.status_code)
                    break
                logger.warning("Provider retry: provider=%s reason=%s attempt=%s delay=%.2fs",
                               provider, exc.reason, attempt + 1, delay)
                sleep(delay)
            else:
                if monotonic() >= deadline:
                    raise ExtractionError(504, "The analysis request timed out. Please try again.", reason="timeout")
                return draft
    if last_error:
        raise last_error
    raise ExtractionError(504, "The analysis request timed out. Please try again.", reason="timeout")
