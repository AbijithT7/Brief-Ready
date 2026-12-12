"""Provider-agnostic extraction dispatch and shared error type."""

from ..config import Settings
from ..schemas.extraction import GeminiExtraction


class ExtractionError(Exception):
    """Error raised when an AI extraction provider fails or returns invalid output."""

    def __init__(self, status_code: int, detail: str):
        super().__init__(detail)
        self.status_code = status_code


def validate_conversation(source: str, settings: Settings) -> None:
    if not source.strip():
        raise ExtractionError(422, "Conversation cannot be empty or whitespace-only.")
    if len(source) > settings.max_conversation_length:
        raise ExtractionError(
            422,
            "Conversation exceeds the maximum length of "
            f"{settings.max_conversation_length} characters.",
        )


def extract_requirements(source: str, settings: Settings) -> GeminiExtraction:
    """Dispatch requirement extraction to the configured AI provider."""
    raw_provider = settings.extraction_provider
    provider = raw_provider.strip().lower() if isinstance(raw_provider, str) else ""
    if provider == "gemini":
        from .gemini import extract_requirements as extract_with_gemini

        return extract_with_gemini(source, settings)
    if provider == "adaption":
        from .adaption import extract_requirements as extract_with_adaption

        return extract_with_adaption(source, settings)
    raise ExtractionError(503, "Extraction provider is not configured or supported.")
