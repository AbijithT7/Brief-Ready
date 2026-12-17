"""PostgreSQL / Neon staging migration robustness tests.

Runs when POSTGRES_STAGING_DATABASE_URL (or a postgresql:// DATABASE_URL) is set.
Uses isolated schemas/tables or cleaned test tables and never touches production data.
"""
import os
from uuid import UUID, uuid4

import pytest
from sqlalchemy import JSON, bindparam, inspect, text
from sqlalchemy.orm import Session

from app.database import create_database_engine
from app.migrations import migrate
from app.models import Analysis, Base, ClarificationQuestion, ExtractedItem


def _postgres_url() -> str | None:
    url = os.environ.get("POSTGRES_STAGING_DATABASE_URL") or os.environ.get("DATABASE_URL") or ""
    if url.startswith(("postgres://", "postgresql://", "postgresql+psycopg://")):
        return url
    return None


pytestmark = pytest.mark.skipif(
    _postgres_url() is None,
    reason="Set DATABASE_URL or POSTGRES_STAGING_DATABASE_URL to a Neon staging PostgreSQL database to run.",
)


@pytest.fixture
def pg_engine():
    schema = f"stage1_verify_{uuid4().hex[:10]}"
    base_url = _postgres_url()
    assert base_url is not None
    admin_engine = create_database_engine(base_url)
    with admin_engine.begin() as conn:
        conn.execute(text(f'CREATE SCHEMA "{schema}"'))

    engine = create_database_engine(base_url)
    from sqlalchemy import event

    @event.listens_for(engine, "connect")
    def _set_search_path(dbapi_conn, _record):
        with dbapi_conn.cursor() as cur:
            cur.execute(f'SET search_path TO "{schema}"')

    try:
        yield engine
    finally:
        engine.dispose()
        with admin_engine.begin() as conn:
            conn.execute(text(f'DROP SCHEMA IF EXISTS "{schema}" CASCADE'))
        admin_engine.dispose()


def test_postgres_fresh_schema_advisory_lock_json_and_idempotency(pg_engine):
    Base.metadata.create_all(pg_engine)
    migrate(pg_engine)
    migrate(pg_engine)  # Idempotent

    with pg_engine.connect() as conn:
        tables = set(inspect(conn).get_table_names())
        assert {"analyses", "extracted_items", "vague_terms", "clarification_questions"} <= tables
        locked = conn.execute(text("SELECT pg_try_advisory_xact_lock(728391)")).scalar()
        assert locked is True

    with Session(pg_engine) as session:
        item = ExtractedItem(
            category="feature",
            original_description="Actually, use Razorpay instead.",
            status="confirmed",
            evidence_quote="Actually, use Razorpay instead.",
            start_offset=0,
            end_offset=30,
            revision_context={"type": "replacement", "superseded_quotes": ["Use Stripe for payments."]},
        )
        analysis = Analysis(
            project_name="Neon JSON check",
            source_text="Actually, use Razorpay instead.",
            checklist=[],
            dismissed_deliverables=[{"id": "d1", "requirement_ids": [], "description": "Old"}],
            checklist_initialized=True,
            items=[item],
            questions=[ClarificationQuestion(question="Which currency?", priority="P2", related_item=item)],
        )
        session.add(analysis)
        session.commit()
        aid = analysis.analysis_id

    with Session(pg_engine) as session:
        loaded = session.get_one(Analysis, aid)
        assert loaded.dismissed_deliverables == [{"id": "d1", "requirement_ids": [], "description": "Old"}]
        assert loaded.checklist_initialized is True
        assert loaded.items[0].revision_context["superseded_quotes"] == ["Use Stripe for payments."]


def test_postgres_upgrades_existing_legacy_tables_safely(pg_engine):
    aid = str(uuid4())
    iid1 = str(uuid4())
    iid2 = str(uuid4())
    qid = str(uuid4())
    with pg_engine.begin() as conn:
        conn.execute(
            text(
                "CREATE TABLE analyses ("
                "analysis_id UUID PRIMARY KEY, project_name VARCHAR, source_text TEXT, "
                "created_at VARCHAR NOT NULL DEFAULT '', updated_at VARCHAR NOT NULL DEFAULT '', "
                "checklist JSON NOT NULL DEFAULT '[]')"
            )
        )
        conn.execute(
            text(
                "CREATE TABLE extracted_items ("
                "id UUID PRIMARY KEY, analysis_id UUID REFERENCES analyses(analysis_id) ON DELETE CASCADE, "
                "category VARCHAR, original_description TEXT, edited_description TEXT, status VARCHAR, "
                "evidence_quote TEXT, start_offset INTEGER, end_offset INTEGER, user_status VARCHAR)"
            )
        )
        conn.execute(
            text(
                "CREATE TABLE clarification_questions ("
                "id UUID PRIMARY KEY, analysis_id UUID REFERENCES analyses(analysis_id) ON DELETE CASCADE, "
                "question TEXT, answer TEXT NOT NULL DEFAULT '', resolution VARCHAR NOT NULL DEFAULT 'open', "
                "history JSON NOT NULL DEFAULT '[]', priority VARCHAR, related_item_id UUID, user_status VARCHAR)"
            )
        )
        legacy_checklist = [
            {
                "id": "m1",
                "description": "Manual task",
                "manual": True,
                "completed": True,
                "status": "approved",
            }
        ]
        conn.execute(
            text(
                "INSERT INTO analyses (analysis_id, project_name, source_text, checklist) "
                "VALUES (CAST(:aid AS UUID), 'Legacy Neon', 'Publish schedule.', :checklist)"
            ).bindparams(bindparam("checklist", type_=JSON)),
            {"aid": aid, "checklist": legacy_checklist},
        )
        conn.execute(
            text(
                "INSERT INTO extracted_items (id, analysis_id, category, original_description, edited_description, status, evidence_quote, start_offset, end_offset, user_status) "
                "VALUES (CAST(:iid AS UUID), CAST(:aid AS UUID), 'deliverable', 'Publish schedule.', :edited, 'confirmed', 'Publish schedule.', 0, 17, 'pending')"
            ),
            {"iid": iid1, "aid": aid, "edited": "Publish schedule.\nClarification answers:\nWhen? Monday"},
        )
        conn.execute(
            text(
                "INSERT INTO extracted_items (id, analysis_id, category, original_description, edited_description, status, evidence_quote, start_offset, end_offset, user_status) "
                "VALUES (CAST(:iid AS UUID), CAST(:aid AS UUID), 'feature', 'Add search.', :edited, 'confirmed', 'Add search.', 0, 11, 'accepted')"
            ),
            {"iid": iid2, "aid": aid, "edited": "Add instant search.\nClarification answers:\nSpeed? 200ms"},
        )
        conn.execute(
            text(
                "INSERT INTO clarification_questions (id, analysis_id, question, answer, resolution, priority, related_item_id, user_status) "
                "VALUES (CAST(:qid AS UUID), CAST(:aid AS UUID), 'When?', 'Monday', 'resolved', 'P2', CAST(:iid AS UUID), 'pending')"
            ),
            {"qid": qid, "aid": aid, "iid": iid1},
        )

    migrate(pg_engine)
    migrate(pg_engine)  # Idempotent

    with Session(pg_engine) as session:
        migrated = session.get_one(Analysis, UUID(aid))
        assert migrated.checklist_initialized is True
        assert any(row.get("manual") and row.get("completed") for row in migrated.checklist)
        assert any(not row.get("manual") and row.get("status") == "draft" for row in migrated.checklist)
        by_id = {str(it.id): it for it in migrated.items}
        assert by_id[iid1].edited_description is None
        assert by_id[iid2].edited_description == "Add instant search."
