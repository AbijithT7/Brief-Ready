from collections.abc import Iterator
from pathlib import Path
from unittest.mock import Mock

import httpx2
import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient

from app.main import create_app
from .gemini_fakes import crud_sample


def pytest_addoption(parser: pytest.Parser) -> None:
    parser.addoption(
        "--live-gemini", action="store_true",
        help="Run the synthetic extraction evaluation cases against the configured Gemini model.",
    )


@pytest.fixture
def gemini_http(monkeypatch: pytest.MonkeyPatch) -> Mock:
    # Exercise the real SDK, replacing its network transport before opening the app.
    monkeypatch.setenv("EXTRACTION_PROVIDER", "gemini")
    monkeypatch.setenv("GEMINI_API_KEY", "offline-test-only")
    monkeypatch.setenv("GEMINI_MODEL", "offline-model")
    monkeypatch.setenv("GOOGLE_GENAI_HTTP_CLIENT", "httpx2")
    reply = Mock(side_effect=crud_sample)
    monkeypatch.setattr(httpx2.HTTPTransport, "handle_request", lambda transport, req: reply(req))
    return reply


@pytest.fixture
def app(tmp_path: Path, monkeypatch: pytest.MonkeyPatch, gemini_http: Mock) -> FastAPI:
    database_path = tmp_path / "test.db"
    monkeypatch.setenv("DATABASE_URL", f"sqlite:///{database_path.as_posix()}")
    monkeypatch.setenv("CORS_ORIGINS", '["http://localhost:4173"]')
    return create_app()


@pytest.fixture
def client(app: FastAPI) -> Iterator[TestClient]:
    with TestClient(app) as client:
        yield client
