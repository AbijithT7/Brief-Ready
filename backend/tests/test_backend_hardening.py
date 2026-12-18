import asyncio
import logging
from unittest.mock import patch

import pytest
from fastapi.testclient import TestClient
from sqlalchemy.exc import OperationalError
from sqlalchemy.orm import Session

from app.main import create_app
from app.middleware import RequestSizeLimitMiddleware
from app.models import Analysis


def test_history_pages_are_bounded_and_deterministic(client):
    with Session(client.app.state.engine) as session:
        from app.api.auth import Account
        from sqlalchemy import select
        owner = session.scalar(select(Account.owner))
        session.add_all(Analysis(owner=owner, project_name="Same name", source_text="Brief") for _ in range(105))
        session.commit()
    default_page = client.get("/api/analyses").json()
    first = client.get("/api/analyses?limit=100").json()
    second = client.get("/api/analyses?limit=100&offset=100").json()
    assert len(default_page) == 50
    assert default_page == first[:50]
    assert len(first) == 100 and len(second) == 5
    assert len({row["analysis_id"] for row in first + second}) == 105
    assert client.get("/api/analyses?offset=105").json() == []


@pytest.mark.parametrize("query", ["limit=0", "limit=101", "offset=-1", "offset=100001", "limit=no"])
def test_invalid_pagination(client, query):
    assert client.get(f"/api/analyses?{query}").status_code == 422


def test_name_and_edit_limits(client, gemini_http):
    response = client.post("/api/analyse", json={"project_name": "x" * 201, "source_text": "Build a page"})
    assert response.status_code == 422
    gemini_http.assert_not_called()
    created = client.post("/api/analyse", json={"project_name": "x" * 200, "source_text": "Build a page"})
    assert created.status_code == 201
    item = created.json()["items"][0]
    path = f"/api/items/{item['id']}"
    assert client.patch(path, json={"description": "x" * 10_000}).status_code == 200
    assert client.patch(path, json={"description": "x" * 10_001}).status_code == 422


def test_readiness_detects_database_failure_without_breaking_liveness(client):
    assert client.get("/api/ready").json() == {"status": "ok"}
    with patch.object(Session, "execute", side_effect=OperationalError("secret", {}, Exception("secret"))):
        response = client.get("/api/ready")
        assert response.status_code == 503
        assert response.json() == {"detail": "Database is unavailable."}
        assert client.get("/api/health").status_code == 200


def test_large_body_rejected_with_cors(app, gemini_http):
    app.state.settings.max_request_bytes = 100
    limited_app = create_app(app.state.settings)
    with TestClient(limited_app) as client:
        response = client.post("/api/analyse", content=b"x" * 101, headers={"Origin": "http://localhost:4173"})
        assert response.status_code == 413
        assert response.headers["access-control-allow-origin"] == "http://localhost:4173"
    gemini_http.assert_not_called()


@pytest.mark.parametrize("declared", [None, b"1"])
def test_chunked_body_limit_cannot_be_bypassed(declared):
    async def run():
        called = False
        sent = []
        chunks = iter([
            {"type": "http.request", "body": b"123", "more_body": True},
            {"type": "http.request", "body": b"456", "more_body": False},
        ])

        async def downstream(scope, receive, send):
            nonlocal called
            called = True

        async def receive():
            return next(chunks)

        async def send(message):
            sent.append(message)

        headers = [] if declared is None else [(b"content-length", declared)]
        await RequestSizeLimitMiddleware(downstream, max_bytes=5)(
            {"type": "http", "headers": headers}, receive, send
        )
        assert not called
        assert sent[0]["status"] == 413

    asyncio.run(run())


def test_unhandled_error_logs_location_without_sensitive_values(app, caplog):
    @app.get("/test-failure")
    def failure():
        raise RuntimeError("private-client-brief")

    with TestClient(app) as client:
        with caplog.at_level(logging.ERROR, logger="app.api.errors"):
            response = client.get("/test-failure?token=private-token", headers={
                "Origin": "http://localhost:4173", "Authorization": "Bearer private-token",
            })
    assert response.status_code == 500
    assert response.json() == {"detail": "Internal server error."}
    assert response.headers["access-control-allow-origin"] == "http://localhost:4173"
    assert response.headers["cache-control"] == "no-store"
    assert "Unhandled RuntimeError on GET /test-failure" in caplog.text
    # Inspect only the application logger; the test HTTP client may log full URLs.
    records = [r.getMessage() for r in caplog.records if r.name == "app.api.errors"]
    assert "private-token" not in "".join(records)
    assert "private-client-brief" not in "".join(records)
