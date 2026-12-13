from fastapi import FastAPI
from fastapi.testclient import TestClient
from starlette.requests import Request

from app.config import Settings
from app.services.rate_limit import AnalysisRateLimiter, client_identifier


def test_rate_limit_is_shared_by_analysis_aliases_and_returns_429(client: TestClient):
    client.app.state.analysis_rate_limiter = AnalysisRateLimiter(limit=1, window_seconds=60)

    created = client.post(
        "/api/analyse",
        json={"project_name": "Pilot", "source_text": "Build a calendar."},
    )
    limited = client.post(
        "/api/analyses",
        json={"project_name": "Pilot", "source_text": "Build another calendar."},
    )

    assert created.status_code == 201
    assert limited.status_code == 429
    assert limited.json() == {"detail": "Analysis rate limit exceeded. Please try again later."}
    assert int(limited.headers["Retry-After"]) > 0
    assert client.get("/api/analyses").status_code == 200


def test_rate_limiter_expires_requests_and_separates_clients():
    limiter = AnalysisRateLimiter(limit=1, window_seconds=10)

    assert limiter.retry_after("client-a", now=100) is None
    assert limiter.retry_after("client-a", now=105) == 5
    assert limiter.retry_after("client-b", now=105) is None
    assert limiter.retry_after("client-a", now=110) is None


def _request(app: FastAPI, peer: str, forwarded: str | None = None) -> Request:
    headers = [] if forwarded is None else [(b"x-forwarded-for", forwarded.encode())]
    return Request({
        "type": "http",
        "http_version": "1.1",
        "method": "POST",
        "scheme": "http",
        "path": "/api/analyse",
        "raw_path": b"/api/analyse",
        "query_string": b"",
        "headers": headers,
        "client": (peer, 1234),
        "server": ("briefready.test", 80),
        "app": app,
    })


def test_render_uses_validated_rightmost_forwarded_client_and_not_user_supplied_prefix():
    app = FastAPI()
    app.state.settings = Settings(_env_file=None, render=True)

    spoofed = _request(app, "10.0.0.5", "203.0.113.99, 198.51.100.24")
    same_client = _request(app, "10.0.0.5", "192.0.2.88, 198.51.100.24")
    other_client = _request(app, "10.0.0.5", "192.0.2.88, 198.51.100.25")

    assert client_identifier(spoofed) == "198.51.100.24"
    assert client_identifier(same_client) == client_identifier(spoofed)
    assert client_identifier(other_client) != client_identifier(spoofed)


def test_non_render_and_invalid_forwarded_headers_fall_back_to_peer():
    app = FastAPI()
    app.state.settings = Settings(_env_file=None, render=False)
    assert client_identifier(_request(app, "192.0.2.10", "203.0.113.4")) == "192.0.2.10"

    app.state.settings.render = True
    assert client_identifier(_request(app, "192.0.2.10", "spoofed")) == "192.0.2.10"
    assert client_identifier(_request(app, "8.8.8.8", "1.1.1.1")) == "8.8.8.8"


def test_render_mode_is_detected_from_render_environment(monkeypatch):
    monkeypatch.setenv("RENDER", "true")
    assert Settings(_env_file=None).render is True


def test_vercel_mode_forwarded_client_and_cors_origins(monkeypatch):
    monkeypatch.setenv("VERCEL", "1")
    monkeypatch.setenv("CORS_ORIGINS", "https://briefready.vercel.app/, http://localhost:5173")
    settings = Settings(_env_file=None)
    assert settings.vercel is True
    assert settings.cors_origins == ["https://briefready.vercel.app", "http://localhost:5173"]

    app = FastAPI()
    app.state.settings = settings
    req = Request({
        "type": "http",
        "http_version": "1.1",
        "method": "POST",
        "scheme": "http",
        "path": "/api/analyse",
        "raw_path": b"/api/analyse",
        "query_string": b"",
        "headers": [(b"x-forwarded-for", b"203.0.113.9, 198.51.100.42")],
        "client": None,
        "server": ("briefready-api.vercel.app", 443),
        "app": app,
    })
    assert client_identifier(req) == "198.51.100.42"
