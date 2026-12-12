from fastapi.testclient import TestClient

from app.services.rate_limit import AnalysisRateLimiter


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
