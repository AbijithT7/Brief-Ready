import pytest
from fastapi.testclient import TestClient

from app.config import Settings
from app.main import create_app
from app.services.adaption import extract_requirements as extract_with_adaption
from app.services.gemini import extract_requirements as extract_with_gemini
from app.services.providers import ExtractionError


@pytest.mark.parametrize(("extractor", "settings"), [
    (extract_with_gemini, Settings(gemini_api_key="test-key", gemini_model="test-model")),
    (
        extract_with_adaption,
        Settings(adaption_api_key="test-key", adaption_model="test-model"),
    ),
])
@pytest.mark.parametrize("source", ["", " \t\n", "a" * 9])
def test_provider_rejects_empty_or_oversized_conversations(extractor, settings, source: str):
    settings.max_conversation_length = 8
    with pytest.raises(ExtractionError) as error:
        extractor(source, settings)

    assert error.value.status_code == 422
    if source.strip():
        assert str(error.value) == "Conversation exceeds the maximum length of 8 characters."
    else:
        assert str(error.value) == "Conversation cannot be empty or whitespace-only."


@pytest.mark.parametrize("provider", ["gemini", "adaption"])
@pytest.mark.parametrize("path", ["/api/analyse", "/api/analyses"])
def test_api_rejects_oversized_conversations_for_each_provider_and_route(
    tmp_path, provider: str, path: str,
):
    settings = Settings(
        database_url=f"sqlite:///{(tmp_path / 'validation.db').as_posix()}",
        extraction_provider=provider,
        max_conversation_length=8,
    )
    with TestClient(create_app(settings)) as client:
        from .conftest import authenticate
        authenticate(client)
        response = client.post(
            path,
            json={"project_name": "Pilot", "source_text": "a" * 9},
        )

    assert response.status_code == 422
    assert response.json() == {
        "detail": "Conversation exceeds the maximum length of 8 characters."
    }


def test_input_limits_are_configurable_from_environment(monkeypatch: pytest.MonkeyPatch):
    monkeypatch.setenv("MAX_CONVERSATION_LENGTH", "120")
    monkeypatch.setenv("ANALYSIS_RATE_LIMIT", "4")
    monkeypatch.setenv("ANALYSIS_RATE_WINDOW_SECONDS", "30")

    settings = Settings(_env_file=None)

    assert settings.max_conversation_length == 120
    assert settings.analysis_rate_limit == 4
    assert settings.analysis_rate_window_seconds == 30
