from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Analysis, ClarificationQuestion, ExtractedItem, VagueTerm


SOURCE = "\r\n\tDesign a modern café homepage.  \r\nKeep the existing logo.\n"
REQUEST = {"project_name": "Website", "source_text": SOURCE}


@pytest.fixture
def created(client: TestClient) -> dict:
    response = client.post("/api/analyses", json=REQUEST)
    assert response.status_code == 201
    return response.json()


def assert_error(response, status_code: int):
    assert response.status_code == status_code
    body = response.json()
    assert set(body) == {"detail"}
    assert isinstance(body["detail"], str) and body["detail"]


@pytest.mark.parametrize("path", ["/api/analyse", "/api/analyses"])
def test_create_and_retrieve_complete_analysis(client: TestClient, path: str):
    response = client.post(path, json=REQUEST)
    assert response.status_code == 201
    analysis = response.json()
    assert set(analysis) == {"analysis_id", "project_name", "project_type", "items", "vague_terms", "questions", "created_at", "updated_at", "checklist"}
    assert str(UUID(analysis["analysis_id"])) == analysis["analysis_id"]
    assert analysis["project_name"] == REQUEST["project_name"]
    assert analysis["project_type"] == "Website"

    item, = analysis["items"]
    quote = "Design a modern café homepage."
    assert item == {
        "id": str(UUID(item["id"])),
        "category": "deliverable",
        "description": quote,
        "status": "unclear",
        "evidence_quote": quote,
        "start_offset": SOURCE.index(quote),
        "end_offset": SOURCE.index(quote) + len(quote),
        "user_status": "pending",
    }
    assert SOURCE[item["start_offset"]:item["end_offset"]] == item["evidence_quote"]
    vague_term, = analysis["vague_terms"]
    assert vague_term["term"] == "modern" and vague_term["context"] == quote
    assert vague_term["question"]
    question, = analysis["questions"]
    assert question["related_item_id"] == item["id"]
    assert question["question"] and question["priority"] == "P3"
    assert question["user_status"] == "pending"

    detail = client.get(f"/api/analyses/{analysis['analysis_id']}")
    assert detail.status_code == 200
    assert detail.json() == {
        **analysis,
        "source_text": SOURCE,
        "items": [{**item, "original_description": quote}],
    }


def test_list_includes_existing_analyses_with_empty_collections(client: TestClient):
    empty = client.get("/api/analyses")
    assert empty.status_code == 200 and empty.json() == []

    with Session(client.app.state.engine) as session:
        from app.api.auth import Account
        existing = Analysis(owner=session.scalar(select(Account.owner)), project_name="Archive", source_text="Prior communication")
        session.add(existing)
        session.commit()
        existing_id = str(existing.analysis_id)

    response = client.post("/api/analyses", json=REQUEST)
    assert response.status_code == 201
    history = client.get("/api/analyses")
    assert history.status_code == 200
    assert history.json() == [
        {
            "analysis_id": existing_id,
            "project_name": "Archive",
            "project_type": "Website",
            "created_at": history.json()[0]["created_at"],
            "updated_at": history.json()[0]["updated_at"],
            "checklist": [],
            "items": [],
            "vague_terms": [],
            "questions": [],
        },
        response.json(),
    ]


def test_item_edits_and_review_decisions_preserve_original(client: TestClient, created: dict):
    item = created["items"][0]
    path = f"/api/items/{item['id']}"
    changes = {"description": "Build a product homepage.", "user_status": "accepted"}
    updated = client.patch(path, json=changes)
    assert updated.status_code == 200
    assert updated.json() == {**item, **changes}

    wording = "Build a bilingual product homepage."
    edit_only = client.patch(path, json={"description": wording})
    assert edit_only.status_code == 200
    assert edit_only.json() == {**item, "description": wording, "user_status": "accepted"}

    for decision in ("rejected", "pending"):
        review = client.patch(path, json={"user_status": decision})
        assert review.status_code == 200
        assert review.json() == {**item, "description": wording, "user_status": decision}

    detail = client.get(f"/api/analyses/{created['analysis_id']}").json()
    assert detail["items"][0] == {
        **item, "description": wording, "original_description": item["description"]
    }


def test_question_review_status_transitions_persist(client: TestClient, created: dict):
    question, = created["questions"]
    path = f"/api/questions/{question['id']}"
    for status in ("accepted", "rejected", "pending"):
        expected = {**question, "user_status": status}
        response = client.patch(path, json={"user_status": status})
        assert response.status_code == 200
        assert response.json() == expected
        detail = client.get(f"/api/analyses/{created['analysis_id']}").json()
        assert detail["questions"] == [expected]
        assert detail["items"][0]["user_status"] == "pending"


@pytest.mark.parametrize("patch", [
    {}, {"user_status": None}, {"user_status": "approved"},
    {"user_status": "accepted", "question": "Overwrite the question"},
])
def test_invalid_question_patch_is_rejected_without_changes(
    client: TestClient, created: dict, patch: dict,
):
    question, = created["questions"]
    assert_error(client.patch(f"/api/questions/{question['id']}", json=patch), 422)
    detail = client.get(f"/api/analyses/{created['analysis_id']}").json()
    assert detail["questions"] == [question]


def test_delete_removes_only_the_selected_analysis_and_its_children(
    client: TestClient, created: dict
):
    other = client.post(
        "/api/analyse", json={"project_name": "Shop", "source_text": "Add a cart"}
    )
    assert other.status_code == 201
    assert other.json()["vague_terms"] == []
    analysis_id = UUID(created["analysis_id"])
    path = f"/api/analyses/{analysis_id}"

    deleted = client.delete(path)
    assert deleted.status_code == 200 and deleted.content == b""
    assert_error(client.get(path), 404)
    assert_error(client.delete(path), 404)
    item_id = created["items"][0]["id"]
    assert_error(client.patch(f"/api/items/{item_id}", json={"user_status": "accepted"}), 404)
    assert client.get("/api/analyses").json() == [other.json()]
    with Session(client.app.state.engine) as session:
        for model in (ExtractedItem, VagueTerm, ClarificationQuestion):
            child_id = session.scalar(select(model.id).where(model.analysis_id == analysis_id))
            assert child_id is None


@pytest.mark.parametrize("payload", [
    {"source_text": "Build a page"},
    {"project_name": "Website"},
    {**REQUEST, "source_text": "\n \t"},
    {**REQUEST, "project_name": ""},
    {**REQUEST, "source_text": None},
    {**REQUEST, "project_name": 123},
    {**REQUEST, "analysis_id": "supplied-by-client"},
])
def test_invalid_creation_does_not_persist(client: TestClient, payload: dict):
    assert_error(client.post("/api/analyses", json=payload), 422)
    assert client.get("/api/analyses").json() == []


@pytest.mark.parametrize("patch", [
    {},
    {"description": " \t "},
    {"description": None},
    {"user_status": None},
    {"user_status": "approved"},
    {"description": "Change", "original_description": "Overwrite original"},
    {"status": "confirmed"},
])
def test_invalid_item_patch_is_rejected_without_changes(
    client: TestClient, created: dict, patch: dict
):
    item = created["items"][0]
    assert_error(client.patch(f"/api/items/{item['id']}", json=patch), 422)
    detail = client.get(f"/api/analyses/{created['analysis_id']}").json()
    assert detail["items"] == [{**item, "original_description": item["description"]}]


@pytest.mark.parametrize(("method", "collection"), [
    ("GET", "analyses"), ("DELETE", "analyses"), ("PATCH", "items"), ("PATCH", "questions"),
])
@pytest.mark.parametrize(("record_id", "code"), [
    ("invalid-uuid", 422),
    ("00000000-0000-4000-8000-000000000000", 404),
])
def test_invalid_and_unknown_resource_ids(
    client: TestClient, method: str, collection: str, record_id: str, code: int
):
    payload = {"user_status": "accepted"} if method == "PATCH" else None
    assert_error(client.request(method, f"/api/{collection}/{record_id}", json=payload), code)


def test_child_insert_failure_rolls_back_analysis(app: FastAPI):
    with TestClient(app, raise_server_exceptions=False) as client:
        from .conftest import authenticate
        authenticate(client)
        # Fail a child insert after the parent and its linked item have been written.
        with app.state.engine.begin() as connection:
            connection.exec_driver_sql(
                "CREATE TRIGGER fail_question BEFORE INSERT ON clarification_questions "
                "BEGIN SELECT RAISE(ABORT, 'test insert failure'); END"
            )
        response = client.post("/api/analyse", json=REQUEST)
        assert_error(response, 500)
        assert response.json()["detail"] == "Internal server error."
        with Session(app.state.engine) as session:
            for model in (Analysis, ExtractedItem, VagueTerm, ClarificationQuestion):
                assert session.scalar(select(model)) is None
