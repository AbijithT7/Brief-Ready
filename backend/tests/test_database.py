from uuid import UUID

import pytest
from fastapi import FastAPI
from fastapi.testclient import TestClient
from sqlalchemy import delete, inspect, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.enums import ItemStatus, QuestionPriority, UserStatus
from app.models import Analysis, ClarificationQuestion, ExtractedItem, VagueTerm
from app.schemas.analysis import AnalysisDetail, AnalysisRequest, AnalysisResponse


@pytest.fixture
def saved_analysis(client: TestClient) -> UUID:
    request = AnalysisRequest(project_name="Website", source_text="Build a modern landing page")
    item = ExtractedItem(
        category="deliverable",
        original_description="Build a landing page",
        status=ItemStatus.confirmed,
        evidence_quote=request.source_text,
        start_offset=0,
        end_offset=len(request.source_text),
    )
    analysis = Analysis(
        project_name=request.project_name,
        source_text=request.source_text,
        items=[item],
        vague_terms=[
            VagueTerm(term="modern", context=request.source_text, question="Which style?")
        ],
        questions=[
            ClarificationQuestion(
                question="When should the page launch?",
                priority=QuestionPriority.P2,
                related_item=item,
            )
        ],
    )
    with Session(client.app.state.engine) as session:
        session.add(analysis)
        session.commit()
        return analysis.analysis_id


def test_startup_creates_tables_and_keeps_data_on_restart(app: FastAPI):
    with TestClient(app):
        engine = app.state.engine
        assert set(inspect(engine).get_table_names()) == {
            "accounts",
            "login_sessions",
            "analyses",
            "extracted_items",
            "vague_terms",
            "clarification_questions",
            "scope_versions",
            "scope_submissions",
            "ambiguity_simulations",
            "verification_criteria",
        }
        with Session(engine) as session:
            analysis = Analysis(project_name="Website", source_text="Build a page")
            session.add(analysis)
            session.commit()
            analysis_id = analysis.analysis_id

    with TestClient(app), Session(app.state.engine) as session:
        assert session.get_one(Analysis, analysis_id).source_text == "Build a page"


def test_analysis_response_and_original_wording_survive_an_edit(
    client: TestClient, saved_analysis: UUID
):
    with Session(client.app.state.engine) as session:
        analysis = session.get_one(Analysis, saved_analysis)
        item = analysis.items[0]
        response = AnalysisResponse.model_validate(analysis).model_dump(mode="json")
        assert response["analysis_id"] == str(saved_analysis)
        assert "source_text" not in response
        assert response["items"][0]["description"] == "Build a landing page"
        assert response["items"][0]["user_status"] == "pending"
        assert response["vague_terms"] == [
            {"term": "modern", "context": analysis.source_text, "question": "Which style?"}
        ]
        assert response["questions"][0]["related_item_id"] == str(item.id)
        assert response["questions"][0]["priority"] == "P2"
        assert response["questions"][0]["user_status"] == "pending"

        item.edited_description = "Build a product landing page"
        item.user_status = UserStatus.accepted
        session.commit()

        detail = AnalysisDetail.model_validate(analysis)
        assert detail.source_text == "Build a modern landing page"
        assert detail.items[0].description == "Build a product landing page"
        assert detail.items[0].user_status == UserStatus.accepted
        assert analysis.items[0].original_description == "Build a landing page"


def test_deleting_an_analysis_cascades_to_all_its_records(
    client: TestClient, saved_analysis: UUID
):
    with Session(client.app.state.engine) as session:
        # A plain DELETE exercises SQLite's foreign keys independently of ORM cascades.
        session.execute(delete(Analysis).where(Analysis.analysis_id == saved_analysis))
        session.commit()

        for model in (ExtractedItem, VagueTerm, ClarificationQuestion):
            assert session.scalar(select(model)) is None


def test_confirmed_item_requires_evidence_but_missing_item_can_have_none(client: TestClient):
    item = ExtractedItem(
        original_description="Launch date", category="timeline", status=ItemStatus.missing
    )
    with Session(client.app.state.engine) as session:
        session.add(Analysis(project_name="Website", source_text="Build a page", items=[item]))
        session.commit()

        item.status = ItemStatus.confirmed
        with pytest.raises(IntegrityError, match="confirmed_item_has_evidence"):
            session.commit()


@pytest.mark.parametrize("status", [ItemStatus.missing, ItemStatus.suggested])
def test_inferred_statuses_cannot_carry_source_evidence(client: TestClient, status: ItemStatus):
    item = ExtractedItem(
        original_description="Inferred item", category="requirement", status=status,
        evidence_quote="Build a page", start_offset=0, end_offset=12,
    )
    with Session(client.app.state.engine) as session:
        session.add(Analysis(project_name="Website", source_text="Build a page", items=[item]))
        with pytest.raises(IntegrityError, match="inferred_item_has_no_evidence"):
            session.commit()


def test_vercel_postgres_engine_uses_null_pool(monkeypatch):
    from unittest.mock import patch
    from sqlalchemy.pool import NullPool
    from app.database import create_database_engine

    monkeypatch.setenv("VERCEL", "1")
    with patch("app.database.create_engine") as mocked_create:
        create_database_engine("postgresql://user:pass@ep-demo-pooler.us-east-2.aws.neon.tech/neondb?sslmode=require")
    url, options = mocked_create.call_args[0][0], mocked_create.call_args[1]
    assert url.drivername == "postgresql+psycopg"
    assert options["poolclass"] is NullPool
    assert options["pool_pre_ping"] is True
