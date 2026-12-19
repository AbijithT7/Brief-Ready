"""Regression tests for the selected project type flowing into AI context and persistence."""
import json
from uuid import UUID

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import Analysis
from app.services.prompts import PROJECT_TYPE_INSTRUCTION
from .gemini_fakes import gemini_response, item, result

PROJECT_TYPES = ("Website", "Mobile app", "Dashboard", "Internal tool")


def _reply(gemini_http, source="Build a gallery."):
    gemini_http.side_effect = None
    gemini_http.return_value = gemini_response(result(
        items=[item(source, source, category="deliverable")],
    ))


def _wire_payload(gemini_http):
    request = gemini_http.call_args.args[0]
    wire = json.loads(request.content)
    payload = json.loads(wire["contents"][0]["parts"][0]["text"])
    instruction = wire["systemInstruction"]["parts"][0]["text"]
    return payload, instruction


def test_project_type_defaults_to_website_when_omitted(client, gemini_http):
    _reply(gemini_http)
    response = client.post("/api/analyse", json={
        "project_name": "Default type brief", "source_text": "Build a gallery.",
    })
    assert response.status_code == 201
    data = response.json()
    assert data["project_type"] == "Website"
    payload, instruction = _wire_payload(gemini_http)
    assert payload == {"source_text": "Build a gallery.", "project_type": "Website"}
    assert PROJECT_TYPE_INSTRUCTION in instruction
    detail = client.get(f"/api/analyses/{data['analysis_id']}").json()
    assert detail["project_type"] == "Website"
    with Session(client.app.state.engine) as session:
        assert session.get_one(Analysis, UUID(data["analysis_id"])).project_type == "Website"


@pytest.mark.parametrize("project_type", PROJECT_TYPES)
def test_selected_project_type_reaches_ai_context_and_persists(client, gemini_http, project_type):
    _reply(gemini_http)
    response = client.post("/api/analyse", json={
        "project_name": f"{project_type} brief",
        "source_text": "Build a gallery.",
        "project_type": project_type,
    })
    assert response.status_code == 201
    data = response.json()
    assert data["project_type"] == project_type
    payload, instruction = _wire_payload(gemini_http)
    assert payload["project_type"] == project_type
    assert "Never treat project_type itself as a client requirement" in instruction
    detail = client.get(f"/api/analyses/{data['analysis_id']}").json()
    assert detail["project_type"] == project_type
    listed = next(row for row in client.get("/api/analyses").json() if row["analysis_id"] == data["analysis_id"])
    assert listed["project_type"] == project_type
    with Session(client.app.state.engine) as session:
        saved = session.get_one(Analysis, UUID(data["analysis_id"]))
        assert saved.project_type == project_type
    # Renaming the project preserves the persisted selection.
    renamed = client.patch(f"/api/analyses/{data['analysis_id']}", json={"project_name": "Renamed brief"})
    assert renamed.status_code == 200 and renamed.json()["project_type"] == project_type


def test_same_message_different_project_types_persist_distinctly(client, gemini_http):
    _reply(gemini_http)
    ids = {}
    for project_type in PROJECT_TYPES:
        response = client.post("/api/analyse", json={
            "project_name": "Typed brief", "source_text": "Build a gallery.", "project_type": project_type,
        })
        assert response.status_code == 201
        ids[project_type] = response.json()["analysis_id"]
    assert len(set(ids.values())) == len(PROJECT_TYPES)
    with Session(client.app.state.engine) as session:
        rows = session.scalars(select(Analysis)).all()
        assert {row.project_type for row in rows} == set(PROJECT_TYPES)
    # Repeating the same type and message is still idempotent per owner.
    repeated = client.post("/api/analyse", json={
        "project_name": "Typed brief", "source_text": "Build a gallery.", "project_type": "Dashboard",
    })
    assert repeated.status_code == 201 and repeated.json()["analysis_id"] == ids["Dashboard"]


def test_analysis_depth_changes_real_provider_instruction_and_retry_identity(client, gemini_http):
    from app.services.prompts import ANALYSIS_DEPTH_INSTRUCTIONS

    _reply(gemini_http)
    body = {"project_name": "Gallery", "source_text": "Build a gallery."}
    quick = client.post("/api/analyse", json=body)
    deep = client.post("/api/analyse", json={**body, "analysis_depth": "thorough"})
    assert quick.status_code == deep.status_code == 201
    assert quick.json()["analysis_id"] != deep.json()["analysis_id"]
    _, instruction = _wire_payload(gemini_http)
    assert ANALYSIS_DEPTH_INSTRUCTIONS["thorough"] in instruction
    retry = client.post("/api/analyse", json={**body, "analysis_depth": "thorough"})
    assert retry.json()["analysis_id"] == deep.json()["analysis_id"]


def test_project_type_is_context_not_a_fabricated_requirement(client, gemini_http):
    _reply(gemini_http, source="Build a gallery.")
    response = client.post("/api/analyse", json={
        "project_name": "Context only", "source_text": "Build a gallery.", "project_type": "Mobile app",
    })
    assert response.status_code == 201
    data = response.json()
    assert data["project_type"] == "Mobile app"
    assert [row["description"] for row in data["items"]] == ["Build a gallery."]
    payload, instruction = _wire_payload(gemini_http)
    assert payload["project_type"] == "Mobile app"
    assert "Every extracted item, quote and status must still be grounded in source_text" in instruction


@pytest.mark.parametrize("value", ["Desktop app", "mobile app", "", None, 3])
def test_invalid_project_type_is_rejected_before_ai_call(client, gemini_http, value):
    response = client.post("/api/analyse", json={
        "project_name": "Invalid type", "source_text": "Build a gallery.", "project_type": value,
    })
    assert response.status_code == 422
    assert set(response.json()) == {"detail"}
    gemini_http.assert_not_called()
