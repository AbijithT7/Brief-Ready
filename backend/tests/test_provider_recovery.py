from unittest.mock import Mock

import pytest

from app.config import Settings
from app.schemas.extraction import GeminiExtraction
from app.services import providers
from app.services.providers import ExtractionError
from .gemini_fakes import reply_with
from .test_scope_history import baseline, saved_brief
from .test_simulation import brief, candidate


@pytest.mark.parametrize(("primary", "fallback"), [("gemini", "adaption"), ("adaption", "gemini")])
def test_transient_failure_retries_then_falls_back(monkeypatch, primary, fallback):
    draft = GeminiExtraction(items=[], suggestions=[], vague_terms=[], questions=[])
    transient = ExtractionError(504, "Provider timed out.", retryable=True)
    call = Mock(side_effect=[transient, transient, draft])
    monkeypatch.setattr(providers, "_extract_once", call)
    monkeypatch.setattr(providers, "sleep", Mock())
    settings = Settings(
        _env_file=None, extraction_provider=primary, extraction_fallback_provider=fallback,
        extraction_retries=1, gemini_api_key="offline", gemini_model="offline",
        adaption_api_key="offline",
    )
    assert providers.extract_requirements("Synthetic client brief.", settings) is draft
    assert [attempt.args[0] for attempt in call.call_args_list] == [primary, primary, fallback]
    providers.sleep.assert_called_once_with(0.25)


def test_quota_failure_skips_retry_and_fallback_uses_remaining_time(monkeypatch):
    now = iter([0, 0, 7, 8])
    monkeypatch.setattr(providers, "monotonic", lambda: next(now))
    monkeypatch.setattr(providers, "sleep", Mock())
    draft = GeminiExtraction(items=[], suggestions=[], vague_terms=[], questions=[])
    call = Mock(side_effect=[providers.provider_http_error("Gemini", 429), draft])
    monkeypatch.setattr(providers, "_extract_once", call)
    settings = Settings(
        _env_file=None, extraction_provider="gemini", extraction_fallback_provider="adaption",
        extraction_retries=2, extraction_total_timeout_seconds=10, adaption_api_key="offline",
    )
    assert providers.extract_requirements("Synthetic client brief.", settings) is draft
    assert call.call_args_list[0].args[2].gemini_timeout_seconds == pytest.approx(10 * 2 / 3)
    assert call.call_args_list[1].args[2].adaption_timeout_seconds == 3
    providers.sleep.assert_not_called()


def test_expired_budget_rejects_late_response(monkeypatch):
    now = iter([0, 0, 11])
    monkeypatch.setattr(providers, "monotonic", lambda: next(now))
    draft = GeminiExtraction(items=[], suggestions=[], vague_terms=[], questions=[])
    monkeypatch.setattr(providers, "_extract_once", Mock(return_value=draft))
    settings = Settings(_env_file=None, extraction_total_timeout_seconds=10)
    with pytest.raises(ExtractionError) as failure:
        providers.extract_requirements("Synthetic client brief.", settings)
    assert failure.value.status_code == 504


def test_adaption_timeout_uses_configured_fallback_with_remaining_budget(monkeypatch):
    now = iter([0, 0, 5, 5, 6])
    monkeypatch.setattr(providers, "monotonic", lambda: next(now))
    monkeypatch.setattr(providers, "sleep", Mock())
    draft = GeminiExtraction(items=[], suggestions=[], vague_terms=[], questions=[])
    call = Mock(side_effect=[
        ExtractionError(504, "Adaption extraction timed out.", retryable=True),
        draft,
    ])
    monkeypatch.setattr(providers, "_extract_once", call)
    settings = Settings(
        _env_file=None, extraction_provider="adaption", extraction_fallback_provider="gemini",
        extraction_retries=0, extraction_total_timeout_seconds=120,
        gemini_api_key="offline", gemini_model="offline",
        adaption_timeout_seconds=75, gemini_timeout_seconds=45,
    )
    assert providers.extract_requirements("Synthetic client brief.", settings) is draft
    assert [attempt.args[0] for attempt in call.call_args_list] == ["adaption", "gemini"]
    assert call.call_args_list[0].args[2].adaption_timeout_seconds == 75
    assert call.call_args_list[1].args[2].gemini_timeout_seconds == 45


def test_adaption_timeout_without_fallback_returns_504_without_other_provider(monkeypatch):
    monkeypatch.setattr(providers, "monotonic", lambda: 0)
    monkeypatch.setattr(providers, "sleep", Mock())
    call = Mock(side_effect=ExtractionError(504, "Adaption extraction timed out.", retryable=True))
    monkeypatch.setattr(providers, "_extract_once", call)
    settings = Settings(
        _env_file=None, extraction_provider="adaption", extraction_fallback_provider=None,
        extraction_retries=0, adaption_timeout_seconds=75,
    )
    with pytest.raises(ExtractionError) as failure:
        providers.extract_requirements("Synthetic client brief.", settings)
    assert failure.value.status_code == 504
    assert [attempt.args[0] for attempt in call.call_args_list] == ["adaption"]


def test_default_timeout_budget_allows_slow_adaption_and_fallback():
    settings = Settings(_env_file=None)
    assert settings.extraction_retries == 2
    assert settings.adaption_timeout_seconds == 75
    assert settings.extraction_total_timeout_seconds == 120
    assert settings.extraction_total_timeout_seconds > settings.adaption_timeout_seconds


def test_unconfigured_fallback_preserves_primary_extraction_error(monkeypatch):
    monkeypatch.setattr(providers, "sleep", Mock())
    call = Mock(side_effect=[
        ExtractionError(502, "Gemini could not complete the extraction."),
        ExtractionError(503, "Adaption extraction is not configured."),
    ])
    monkeypatch.setattr(providers, "_extract_once", call)
    settings = Settings(
        _env_file=None, extraction_provider="gemini", extraction_fallback_provider="adaption",
        extraction_retries=0,
    )
    with pytest.raises(ExtractionError) as failure:
        providers.extract_requirements("Synthetic client brief.", settings)
    assert failure.value.status_code == 502
    assert str(failure.value) == "Gemini could not complete the extraction."
    call.assert_called_once()


def test_two_bounded_retries_leave_time_for_configured_fallback(monkeypatch):
    clock = [0]
    delays = []
    calls = []
    draft = GeminiExtraction(items=[], suggestions=[], vague_terms=[], questions=[])
    monkeypatch.setattr(providers, "monotonic", lambda: clock[0])

    def wait(delay):
        delays.append(delay)
        clock[0] += delay

    def invoke(provider, source, config):
        seconds = getattr(config, f"{provider}_timeout_seconds")
        calls.append((provider, seconds))
        if provider == "gemini":
            clock[0] += seconds
            raise providers.provider_timeout("Gemini")
        return draft

    monkeypatch.setattr(providers, "sleep", wait)
    monkeypatch.setattr(providers, "_extract_once", invoke)
    settings = Settings(_env_file=None, extraction_fallback_provider="adaption", adaption_api_key="offline")
    assert providers.extract_requirements("Synthetic client brief.", settings) is draft
    assert [provider for provider, _ in calls] == ["gemini", "gemini", "gemini", "adaption"]
    assert delays == [0.25, 0.5]
    assert calls[-1][1] >= 40


def _workflow_target(client, gemini_http, workflow):
    from .gemini_fakes import item, result
    from .test_simulation import options as sim_options

    project = brief(client, gemini_http) if workflow == "simulation" else saved_brief(
        client, gemini_http, ("Build a calendar.", "deliverable"),
    )
    base = f"/api/analyses/{project['analysis_id']}"
    if workflow == "scope":
        baseline(client, project)
        return project, {
            "path": base + "/scope/submissions",
            "payload": {"source_text": "Add calendar reminders."},
            "empty_path": base + "/scope/submissions",
            "expected_status": 201,
            "fallback_payload": {
                **result([item("Add calendar reminders.", "Add calendar reminders.", category="feature")]),
                "scope_comparisons": [],
            },
        }
    if workflow == "simulation":
        _, _, sim_path = candidate(client, project)
        return project, {
            "path": sim_path + "/generate",
            "payload": None,
            "empty_path": sim_path,
            "expected_status": 200,
            "fallback_payload": {"interpretations": sim_options()},
        }
    if workflow == "definition":
        _, version = baseline(client, project)
        criteria_path = base + "/definition-of-done/criteria"
        return project, {
            "path": criteria_path + "/generate",
            "payload": {"expected_scope_version": 1, "requirement_id": version["requirements"][0]["id"]},
            "empty_path": criteria_path,
            "expected_status": 200,
            "fallback_payload": {"criteria": [{
                "title": "Calendar view",
                "verification_steps": "Open the delivered application and inspect the calendar view.",
                "expected_result": "The calendar view is present.",
                "supporting_quote": "Build a calendar.",
            }]},
        }
    return project, {
        "path": "/api/analyse",
        "payload": {"project_name": "New project", "source_text": "Build a calendar."},
        "empty_path": None,
        "expected_status": 201,
        "fallback_payload": result([item("Build a calendar.", "Build a calendar.", category="deliverable")]),
    }


@pytest.mark.parametrize("workflow", ["extraction", "scope", "simulation", "definition"])
@pytest.mark.parametrize(("failure_kind", "expected_status", "expected_message", "expected_attempts"), [
    ("quota", 429, "rate limit or quota", 1),
    ("outage", 503, "temporarily unavailable", 3),
    ("network", 503, "network error", 3),
])
def test_provider_errors_are_distinct_bounded_and_keep_saved_data(
    client, gemini_http, monkeypatch, workflow, failure_kind, expected_status, expected_message, expected_attempts,
):
    import httpx2

    monkeypatch.setattr(providers, "sleep", Mock())
    project, target = _workflow_target(client, gemini_http, workflow)
    base = f"/api/analyses/{project['analysis_id']}"
    before = client.get(base).json()
    projects_before = client.get("/api/analyses").json()
    calls = gemini_http.call_count
    if failure_kind == "quota":
        reply_with(gemini_http, httpx2.Response(429, json={
            "error": {"code": 429, "status": "RESOURCE_EXHAUSTED", "message": "Sensitive upstream details"},
        }))
    elif failure_kind == "outage":
        reply_with(gemini_http, httpx2.Response(503, json={
            "error": {"code": 503, "status": "UNAVAILABLE", "message": "Sensitive upstream details"},
        }))
    else:
        gemini_http.side_effect = httpx2.ConnectError("Sensitive upstream details")

    response = client.post(target["path"], json=target["payload"])
    assert response.status_code == expected_status, response.text
    assert expected_message in response.json()["detail"]
    assert "Sensitive upstream details" not in response.text
    assert gemini_http.call_count == calls + expected_attempts
    assert client.get(base).json() == before
    assert client.get("/api/analyses").json() == projects_before
    if workflow == "simulation":
        assert client.get(target["empty_path"]).status_code == 404
    elif target["empty_path"]:
        assert client.get(target["empty_path"]).json() == []


@pytest.mark.parametrize("workflow", ["extraction", "scope", "simulation", "definition"])
def test_configured_adaption_fallback_recovers_all_workflows(client, gemini_http, monkeypatch, workflow):
    import httpx
    import httpx2
    from pydantic import SecretStr
    from .test_adaption import adaption_response

    monkeypatch.setattr(providers, "sleep", Mock())
    _, target = _workflow_target(client, gemini_http, workflow)
    settings = client.app.state.settings
    settings.extraction_fallback_provider = "adaption"
    settings.adaption_api_key = SecretStr("offline-adaption-key")
    adaption_mock = Mock(return_value=adaption_response(target["fallback_payload"]))
    monkeypatch.setattr(httpx.HTTPTransport, "handle_request", lambda transport, req: adaption_mock(req))
    calls = gemini_http.call_count
    reply_with(gemini_http, httpx2.Response(429, json={
        "error": {"code": 429, "status": "RESOURCE_EXHAUSTED", "message": "quota"},
    }))

    response = client.post(target["path"], json=target["payload"])
    assert response.status_code == target["expected_status"], response.text
    assert gemini_http.call_count == calls + 1
    assert adaption_mock.call_count == 1


def test_settings_normalizes_fallback_provider_and_handles_missing_http_code():
    assert Settings(_env_file=None, extraction_fallback_provider="").extraction_fallback_provider is None
    assert Settings(_env_file=None, extraction_fallback_provider=" Adaption ").extraction_fallback_provider == "adaption"
    err = providers.provider_http_error("Gemini", None)
    assert err.status_code == 502
