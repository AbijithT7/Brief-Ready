"""End-to-end tests for the Briefly AI assistant API and service."""

from uuid import uuid4

from fastapi.testclient import TestClient

from app.config import Settings
from app.enums import ItemStatus, QuestionPriority, UserStatus
from app.main import create_app
from app.models import Analysis, ClarificationQuestion, ExtractedItem, VagueTerm
from app.services import guide
from app.services.providers import ExtractionError
from app.schemas.assistant import AssistantReply
from sqlalchemy.orm import Session


def _make_app(tmp_path, **overrides):
    db_path = tmp_path / "briefly_test.db"
    settings = Settings(
        database_url=f"sqlite:///{db_path}",
        gemini_api_key=overrides.pop("gemini_api_key", None),
        gemini_model=overrides.pop("gemini_model", ""),
        adaption_api_key=overrides.pop("adaption_api_key", None),
        adaption_model=overrides.pop("adaption_model", ""),
        guide_api_key=overrides.pop("guide_api_key", None),
        guide_model=overrides.pop("guide_model", ""),
        agentrouter_api_key=overrides.pop("agentrouter_api_key", None),
        agentrouter_base_url=overrides.pop("agentrouter_base_url", "https://agentrouter.org/v1"),
        briefly_model=overrides.pop("briefly_model", ""),
        extraction_provider=overrides.pop("extraction_provider", "gemini"),
        extraction_fallback_provider=overrides.pop("extraction_fallback_provider", None),
        **overrides,
    )
    return create_app(settings), settings


def _register(client: TestClient, email: str, password: str = "StrongPass123!"):
    res = client.post("/api/auth/register", json={"email": email, "password": password})
    assert res.status_code == 200, res.text
    data = res.json()
    return data["owner"], {"Authorization": f"Bearer {data['token']}"}


def _seed_project(app, owner: str) -> dict:
    with Session(app.state.engine) as db:
        analysis_id = uuid4()
        confirmed_id = uuid4()
        unclear_id = uuid4()
        missing_id = uuid4()
        question_id = uuid4()

        project = Analysis(
            analysis_id=analysis_id,
            owner=owner,
            project_name="Acme Studio Redesign",
            source_text="Build a modern booking site by June 15. Budget is TBD. Maybe include gift cards.",
            checklist=[{"id": "d1", "description": "Deliver responsive booking page", "category": "Design", "completed": False, "status": "approved"}],
            items=[
                ExtractedItem(
                    id=confirmed_id,
                    analysis_id=analysis_id,
                    category="deliverable",
                    original_description="Build a booking site",
                    status=ItemStatus.confirmed,
                    evidence_quote="Build a modern booking site",
                    start_offset=0,
                    end_offset=27,
                    user_status=UserStatus.accepted,
                ),
                ExtractedItem(
                    id=unclear_id,
                    analysis_id=analysis_id,
                    category="feature",
                    original_description="Gift cards option",
                    status=ItemStatus.unclear,
                    evidence_quote="Maybe include gift cards.",
                    start_offset=56,
                    end_offset=81,
                    user_status=UserStatus.pending,
                ),
                ExtractedItem(
                    id=missing_id,
                    analysis_id=analysis_id,
                    category="budget",
                    original_description="Final budget ceiling is unspecified",
                    status=ItemStatus.missing,
                    evidence_quote=None,
                    start_offset=None,
                    end_offset=None,
                    user_status=UserStatus.pending,
                ),
            ],
            vague_terms=[
                VagueTerm(
                    analysis_id=analysis_id,
                    term="modern",
                    context="Build a modern booking site",
                    question="Which visual style or reference sites fit 'modern'?",
                )
            ],
            questions=[
                ClarificationQuestion(
                    id=question_id,
                    analysis_id=analysis_id,
                    question="What is your confirmed budget range?",
                    priority=QuestionPriority.P1,
                    related_item_id=missing_id,
                    user_status=UserStatus.pending,
                    answer="",
                    resolution="open",
                )
            ],
        )
        db.add(project)
        db.commit()
        return {
            "analysis_id": str(analysis_id),
            "confirmed_id": str(confirmed_id),
            "unclear_id": str(unclear_id),
            "missing_id": str(missing_id),
            "question_id": str(question_id),
        }


def test_assistant_requires_auth(tmp_path):
    app, _ = _make_app(tmp_path)
    with TestClient(app) as client:
        assert client.get("/api/assistant/status").status_code == 401
        assert client.post("/api/assistant", json={"question": "Hello"}).status_code == 401
        assert client.post(f"/api/analyses/{uuid4()}/assistant", json={"question": "Hello"}).status_code == 401


def test_assistant_unconfigured_returns_honest_503(tmp_path):
    app, _ = _make_app(tmp_path)
    with TestClient(app) as client:
        owner, headers = _register(client, "user@example.com")
        ids = _seed_project(app, owner)

        status_res = client.get("/api/assistant/status", headers=headers)
        assert status_res.status_code == 200
        assert status_res.json() == {"configured": False, "provider": None}

        res = client.post(
            f"/api/analyses/{ids['analysis_id']}/assistant",
            json={"question": "What is missing?"},
            headers=headers,
        )
        assert res.status_code == 503
        assert "not configured" in res.json()["detail"].lower()

        gen = client.post("/api/assistant", json={"question": "Hi Briefly"}, headers=headers)
        assert gen.status_code == 503


def test_project_assistant_uses_full_context_and_sanitizes_refs(tmp_path, monkeypatch):
    app, _ = _make_app(
        tmp_path,
        gemini_api_key="test-gemini-key",
        gemini_model="gemini-3-flash-preview",
    )
    captured = {}

    def fake_generate_structured(payload, instruction, schema, settings):
        import json
        captured["payload"] = json.loads(payload)
        captured["instruction"] = instruction
        captured["schema"] = schema
        return AssistantReply(
            answer="You have 1 confirmed, 1 unclear, and 1 missing requirement. The budget is still unspecified.",
            mood="analysing",
            follow_ups=["Draft a budget question", "Explain 'modern' risk"],
            suggested_clarification="Hi! Could you share your target budget range and whether gift cards are in phase 1?",
            referenced_item_ids=[captured["payload"]["brief_context"]["requirements"]["missing"][0]["id"], "fake-id"],
            referenced_question_ids=[captured["payload"]["brief_context"]["clarification_questions"][0]["id"], "bad-q"],
            referenced_terms=["modern", "hallucinated-term"],
        )

    monkeypatch.setattr(guide, "generate_structured", fake_generate_structured)

    with TestClient(app) as client:
        owner, headers = _register(client, "owner@example.com")
        ids = _seed_project(app, owner)

        status_res = client.get("/api/assistant/status", headers=headers)
        assert status_res.status_code == 200
        assert status_res.json() == {"configured": True, "provider": "gemini"}

        res = client.post(
            f"/api/analyses/{ids['analysis_id']}/assistant",
            json={
                "question": "Explain the gaps and risks in this brief.",
                "history": [{"role": "user", "content": "Hi Briefly!"}],
                "context": {"page": "workspace-detail", "active_section": "requirements"},
            },
            headers=headers,
        )
        assert res.status_code == 200, res.text
        data = res.json()
        assert data["mood"] == "analysing"
        assert data["provider"] == "gemini"
        assert data["referenced_item_ids"] == [ids["missing_id"]]
        assert data["referenced_question_ids"] == [ids["question_id"]]
        assert data["referenced_terms"] == ["modern"]
        assert data["suggested_clarification"] is not None
        assert len(data["follow_ups"]) == 2

        brief = captured["payload"]["brief_context"]
        assert brief["project_name"] == "Acme Studio Redesign"
        assert brief["summary_counts"]["confirmed"] == 1
        assert brief["summary_counts"]["unclear"] == 1
        assert brief["summary_counts"]["missing"] == 1
        assert brief["summary_counts"]["vague_terms"] == 1
        assert brief["summary_counts"]["open_questions"] == 1
        assert brief["deliverables"][0]["description"] == "Deliver responsive booking page"
        assert "Budget is TBD" in brief["client_source_text"]
        assert captured["payload"]["conversation_history"] == [{"role": "user", "content": "Hi Briefly!"}]


def test_general_assistant_includes_saved_projects_and_draft(tmp_path, monkeypatch):
    app, _ = _make_app(
        tmp_path,
        extraction_provider="adaption",
        adaption_api_key="test-adaption-key",
        adaption_model="deepseek-v4-flash",
    )
    captured = {}

    def fake_generate_structured(payload, instruction, schema, settings):
        import json
        captured["payload"] = json.loads(payload)
        return AssistantReply(
            answer="Before analysing your draft, add a target launch date and clarify who supplies the copy.",
            mood="speaking",
            follow_ups=["Suggest questions to ask the client"],
            referenced_item_ids=["should-be-cleared"],
        )

    monkeypatch.setattr(guide, "generate_structured", fake_generate_structured)

    with TestClient(app) as client:
        owner, headers = _register(client, "draft@example.com")
        _seed_project(app, owner)

        res = client.post(
            "/api/assistant",
            json={
                "question": "What should I check in this draft?",
                "context": {
                    "page": "new",
                    "draft": {
                        "project_name": "Bakery Shop",
                        "project_type": "Website",
                        "source_text": "Need an online bakery store fast.",
                    },
                },
            },
            headers=headers,
        )
        assert res.status_code == 200, res.text
        body = res.json()
        assert body["provider"] == "adaption"
        assert body["referenced_item_ids"] == []
        assert captured["payload"]["mode"] == "workspace_guide"
        assert captured["payload"]["saved_projects_summary"][0]["project_name"] == "Acme Studio Redesign"
        assert captured["payload"]["page_context"]["draft"]["project_name"] == "Bakery Shop"


def test_assistant_owner_isolation_and_error_propagation(tmp_path, monkeypatch):
    app, _ = _make_app(
        tmp_path,
        gemini_api_key="test-gemini-key",
        gemini_model="gemini-3-flash-preview",
    )

    def fail_provider(payload, instruction, schema, settings):
        raise ExtractionError(429, "Gemini rate limit reached.")

    monkeypatch.setattr(guide, "generate_structured", fail_provider)

    with TestClient(app) as client:
        owner_a, headers_a = _register(client, "a@example.com")
        _, headers_b = _register(client, "b@example.com")
        ids = _seed_project(app, owner_a)

        # User B cannot access User A's project via Briefly
        other = client.post(
            f"/api/analyses/{ids['analysis_id']}/assistant",
            json={"question": "Show me everything"},
            headers=headers_b,
        )
        assert other.status_code == 404

        # Upstream error propagates cleanly
        err = client.post(
            f"/api/analyses/{ids['analysis_id']}/assistant",
            json={"question": "What is missing?"},
            headers=headers_a,
        )
        assert err.status_code == 429
        assert "rate limit" in err.json()["detail"].lower()

        # Blank question rejected with 422
        bad = client.post(
            f"/api/analyses/{ids['analysis_id']}/assistant",
            json={"question": ""},
            headers=headers_a,
        )
        assert bad.status_code == 422


def test_agentrouter_partial_config_reports_missing_vars(tmp_path):
    dir_a = tmp_path / "a"
    dir_a.mkdir()
    app_no_model, _ = _make_app(dir_a, agentrouter_api_key="sk-test-secret")
    with TestClient(app_no_model) as client:
        _, headers = _register(client, "nomodel@example.com")
        assert client.get("/api/assistant/status", headers=headers).json() == {
            "configured": False,
            "provider": None,
        }
        res = client.post("/api/assistant", json={"question": "Hi"}, headers=headers)
        assert res.status_code == 503
        detail = res.json()["detail"]
        assert "not configured" in detail.lower()
        assert "BRIEFLY_MODEL" in detail
        assert "sk-test-secret" not in detail

    dir_b = tmp_path / "b"
    dir_b.mkdir()
    app_no_key, _ = _make_app(dir_b, briefly_model="deepseek-chat")
    with TestClient(app_no_key) as client:
        _, headers = _register(client, "nokey@example.com")
        res = client.post("/api/assistant", json={"question": "Hi"}, headers=headers)
        assert res.status_code == 503
        assert "AGENTROUTER_API_KEY" in res.json()["detail"]


def test_agentrouter_priority_context_history_and_think_strip(tmp_path, monkeypatch):
    import json
    import httpx2

    app, _ = _make_app(
        tmp_path,
        gemini_api_key="gemini-for-extraction",
        gemini_model="gemini-3-flash-preview",
        agentrouter_api_key="sk-agentrouter-test-key",
        agentrouter_base_url="https://agentrouter.org/v1/",
        briefly_model="deepseek-v4-pro",
    )
    captured = {}

    class FakeClient:
        def __init__(self, timeout):
            captured["timeout"] = timeout

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, json=None, headers=None):
            captured["url"] = url
            captured["body"] = json
            captured["headers"] = headers
            raw = (
                "<think>Checking confirmed, unclear, missing items.</think>\n"
                "```json\n"
                '{"answer":"Your budget is missing and gift cards are unclear.","mood":"analysing",'
                '"follow_ups":["Draft a budget question"],'
                '"suggested_clarification":"Could you confirm your target budget range?",'
                '"referenced_item_ids":["' + captured["expected_missing_id"] + '","hallucinated-id"],'
                '"referenced_question_ids":["' + captured["expected_question_id"] + '"],'
                '"referenced_terms":["modern","nope"]}\n'
                "```"
            )
            return httpx2.Response(
                200,
                json={"choices": [{"message": {"role": "assistant", "content": raw}, "finish_reason": "stop"}]},
            )

    monkeypatch.setattr(guide.httpx2, "Client", FakeClient)

    with TestClient(app) as client:
        owner, headers = _register(client, "ar@example.com")
        ids = _seed_project(app, owner)
        captured["expected_missing_id"] = ids["missing_id"]
        captured["expected_question_id"] = ids["question_id"]

        status = client.get("/api/assistant/status", headers=headers)
        assert status.status_code == 200
        assert status.json() == {"configured": True, "provider": "agentrouter"}

        res = client.post(
            f"/api/analyses/{ids['analysis_id']}/assistant",
            json={
                "question": "Explain the gaps in my brief.",
                "history": [
                    {"role": "user", "content": "Hey Briefly!"},
                    {"role": "assistant", "content": "Hi! Ready to help with Acme Studio Redesign."},
                ],
                "context": {"page": "workspace-detail", "active_section": "requirements"},
            },
            headers=headers,
        )
        assert res.status_code == 200, res.text
        data = res.json()
        assert data["provider"] == "agentrouter"
        assert data["mood"] == "analysing"
        assert data["answer"] == "Your budget is missing and gift cards are unclear."
        assert data["suggested_clarification"] == "Could you confirm your target budget range?"
        assert data["referenced_item_ids"] == [ids["missing_id"]]
        assert data["referenced_question_ids"] == [ids["question_id"]]
        assert data["referenced_terms"] == ["modern"]

        assert captured["url"] == "https://agentrouter.org/v1/chat/completions"
        assert captured["headers"]["Authorization"] == "Bearer sk-agentrouter-test-key"
        assert captured["body"]["model"] == "deepseek-v4-pro"
        assert captured["body"]["stream"] is False

        messages = captured["body"]["messages"]
        assert messages[0]["role"] == "system"
        assert "Acme Studio Redesign" in messages[0]["content"]
        assert "Build a modern booking site" in messages[0]["content"]
        assert "Final budget ceiling is unspecified" in messages[0]["content"]
        assert "Gift cards option" in messages[0]["content"]
        assert "What is your confirmed budget range?" in messages[0]["content"]
        assert "Deliver responsive booking page" in messages[0]["content"]
        assert messages[1] == {"role": "user", "content": "Hey Briefly!"}
        assert messages[2] == {"role": "assistant", "content": "Hi! Ready to help with Acme Studio Redesign."}
        assert messages[3] == {"role": "user", "content": "Explain the gaps in my brief."}
        # Ensure extraction provider config remains Gemini untouched
        assert app.state.settings.extraction_provider == "gemini"
        assert app.state.settings.gemini_model == "gemini-3-flash-preview"
        assert json.loads(json.dumps(data))["provider"] == "agentrouter"


def test_agentrouter_plain_text_reply_supported(tmp_path, monkeypatch):
    import httpx2

    app, _ = _make_app(
        tmp_path,
        agentrouter_api_key="sk-test",
        agentrouter_base_url="https://agentrouter.org/v1",
        briefly_model="deepseek-chat",
    )

    class PlainTextClient:
        def __init__(self, timeout):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, json=None, headers=None):
            return httpx2.Response(
                200,
                json={
                    "choices": [
                        {
                            "message": {
                                "role": "assistant",
                                "content": "The main gap is the missing budget ceiling.",
                            }
                        }
                    ]
                },
            )

    monkeypatch.setattr(guide.httpx2, "Client", PlainTextClient)

    with TestClient(app) as client:
        _, headers = _register(client, "plain@example.com")
        res = client.post("/api/assistant", json={"question": "What is missing?"}, headers=headers)
        assert res.status_code == 200, res.text
        data = res.json()
        assert data["provider"] == "agentrouter"
        assert data["mood"] == "speaking"
        assert data["answer"] == "The main gap is the missing budget ceiling."


def test_agentrouter_error_handling_never_leaks_key_or_logs_out(tmp_path, monkeypatch):
    import httpx2

    secret = "sk-super-secret-value-12345"
    app, _ = _make_app(
        tmp_path,
        agentrouter_api_key=secret,
        agentrouter_base_url="https://agentrouter.org/v1",
        briefly_model="deepseek-chat",
    )
    outcome = {}

    class ErrorClient:
        def __init__(self, timeout):
            pass

        def __enter__(self):
            return self

        def __exit__(self, *args):
            return False

        def post(self, url, json=None, headers=None):
            if "exc" in outcome:
                raise outcome["exc"]
            return outcome["response"]

    monkeypatch.setattr(guide.httpx2, "Client", ErrorClient)

    with TestClient(app) as client:
        _, headers = _register(client, "errors@example.com")

        # Upstream 401 -> backend returns 502 (must NOT return 401 which logs out user!)
        outcome.clear()
        outcome["response"] = httpx2.Response(401, json={"error": {"message": f"bad key {secret}"}})
        r401 = client.post("/api/assistant", json={"question": "Hi"}, headers=headers)
        assert r401.status_code == 502
        assert secret not in r401.text
        assert "AGENTROUTER_API_KEY" in r401.json()["detail"]

        # Upstream 404 -> 502
        outcome.clear()
        outcome["response"] = httpx2.Response(404, json={"error": {"message": "model not found"}})
        r404 = client.post("/api/assistant", json={"question": "Hi"}, headers=headers)
        assert r404.status_code == 502
        assert "BRIEFLY_MODEL" in r404.json()["detail"]

        # Upstream 429 -> 429
        outcome.clear()
        outcome["response"] = httpx2.Response(429, json={"error": {"message": "rate limit"}})
        r429 = client.post("/api/assistant", json={"question": "Hi"}, headers=headers)
        assert r429.status_code == 429

        # Timeout -> 504
        outcome.clear()
        outcome["exc"] = httpx2.ReadTimeout("timed out")
        r504 = client.post("/api/assistant", json={"question": "Hi"}, headers=headers)
        assert r504.status_code == 504

        # Network error -> 503
        outcome.clear()
        outcome["exc"] = httpx2.ConnectError("connection refused")
        r503 = client.post("/api/assistant", json={"question": "Hi"}, headers=headers)
        assert r503.status_code == 503

        # Malformed JSON inside content -> 502
        outcome.clear()
        outcome["response"] = httpx2.Response(
            200, json={"choices": [{"message": {"content": '{"answer": "broken'}}]}
        )
        rbad = client.post("/api/assistant", json={"question": "Hi"}, headers=headers)
        assert rbad.status_code == 502
