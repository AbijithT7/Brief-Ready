"""PostgreSQL / Neon staging migration robustness tests.

Runs against an operator-verified staging branch set in POSTGRES_STAGING_DATABASE_URL.
Use a direct connection. Each test creates and drops a schema with a unique name.
"""
import os
from uuid import UUID, uuid4

import pytest
from sqlalchemy import JSON, bindparam, inspect, text
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session

from app.config import Settings
from app.database import create_database_engine
from app.migrations import migrate
from app.models import Analysis, ClarificationQuestion, ExtractedItem


def _postgres_url() -> str | None:
    url = os.environ.get("POSTGRES_STAGING_DATABASE_URL") or ""
    if url.startswith(("postgres://", "postgresql://", "postgresql+psycopg://")):
        return url
    return None


pytestmark = pytest.mark.skipif(
    _postgres_url() is None,
    reason="Set POSTGRES_STAGING_DATABASE_URL to a Neon staging PostgreSQL database to run.",
)


@pytest.fixture
def pg_engine():
    schema = f"briefready_verify_{uuid4().hex}"
    base_url = _postgres_url()
    assert base_url is not None
    staging = make_url(base_url)
    app_database = make_url(Settings().database_url)
    if staging.host and app_database.host and (
        staging.host.split(".", 1)[0].removesuffix("-pooler")
        == app_database.host.split(".", 1)[0].removesuffix("-pooler")
    ):
        pytest.fail("Staging must use a different endpoint from the configured application database.")
    if staging.host and staging.host.split(".", 1)[0].endswith("-pooler"):
        pytest.fail("Use the direct staging endpoint so the isolated schema stays selected.")
    admin_engine = create_database_engine(base_url)
    with admin_engine.begin() as conn:
        conn.execute(text(f'CREATE SCHEMA "{schema}"'))

    engine = create_database_engine(base_url)
    from sqlalchemy import event

    @event.listens_for(engine, "connect")
    def _set_search_path(dbapi_conn, _record):
        # Keep the search path when an application session rolls back.
        autocommit = dbapi_conn.autocommit
        dbapi_conn.autocommit = True
        try:
            with dbapi_conn.cursor() as cur:
                cur.execute(f'SET search_path TO "{schema}"')
        finally:
            dbapi_conn.autocommit = autocommit

    try:
        yield engine
    finally:
        engine.dispose()
        with admin_engine.begin() as conn:
            conn.execute(text(f'DROP SCHEMA IF EXISTS "{schema}" CASCADE'))
        admin_engine.dispose()


def test_postgres_fresh_schema_advisory_lock_json_and_idempotency(pg_engine):
    migrate(pg_engine, initialize=True)
    migrate(pg_engine, initialize=True)

    with pg_engine.connect() as conn:
        tables = set(inspect(conn).get_table_names())
        assert {
            "analyses", "extracted_items", "vague_terms", "clarification_questions",
            "accounts", "login_sessions", "scope_versions", "scope_submissions",
            "ambiguity_simulations", "verification_criteria",
        } <= tables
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


def test_postgres_scope_approval_serializes_competing_writes(pg_engine):
    from concurrent.futures import ThreadPoolExecutor
    from threading import Barrier

    from app.models import ScopeSubmission
    from app.services import scope_history

    migrate(pg_engine, initialize=True)
    owner = str(uuid4())
    with Session(pg_engine, expire_on_commit=False, info={"owner": owner}) as session:
        quote = "Build a calendar."
        project = Analysis(project_name="Calendar", source_text=quote, owner=owner, items=[
            ExtractedItem(
                category="deliverable", original_description=quote, status="confirmed",
                evidence_quote=quote, start_offset=0, end_offset=len(quote), user_status="accepted",
            ),
        ])
        session.add(project)
        session.commit()
        project_id = project.analysis_id
        scope_history.publish_baseline(session, project_id)
        attempts = []
        for name in ("Audit log", "Search"):
            submission_id, change_id = uuid4(), uuid4()
            session.add(ScopeSubmission(
                id=submission_id, analysis_id=project_id, base_version=1, review_version=1,
                source_text=name, source_digest=name, submitted_at=scope_history.now(), submitted_by=owner,
                changes=[{
                    "id": str(change_id), "previous_requirement": None, "classification": "new",
                    "proposed_requirement": {"id": str(uuid4()), "description": name}, "status": "pending",
                }],
            ))
            attempts.append((submission_id, change_id))
        session.commit()

    gate = Barrier(2)

    def approve(attempt):
        with Session(pg_engine, info={"owner": owner}) as session:
            gate.wait(timeout=10)
            try:
                scope_history.review(session, project_id, *attempt, "approved", 1)
            except scope_history.ScopeError as exc:
                return exc.status_code
            return 200

    with ThreadPoolExecutor(max_workers=2) as pool:
        assert sorted(pool.map(approve, attempts)) == [200, 409]
    with Session(pg_engine) as session:
        assert [row.version for row in session.scalars(scope_history.versions(project_id))] == [2, 1]
        assert len(scope_history.latest(session, project_id).requirements) == 2


@pytest.mark.parametrize("has_answer_history", [False, True])
def test_postgres_upgrades_existing_legacy_tables_safely(pg_engine, has_answer_history):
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
        conn.exec_driver_sql(
            "CREATE TABLE vague_terms (id UUID PRIMARY KEY, "
            "analysis_id UUID REFERENCES analyses(analysis_id) ON DELETE CASCADE, "
            "term VARCHAR, context TEXT, question TEXT)"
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
        conn.execute(text(
            "INSERT INTO vague_terms (id, analysis_id, term, context, question) "
            "VALUES (:vid, :aid, 'instant', 'Add instant search.', 'How fast?')"
        ), {"vid": uuid4(), "aid": UUID(aid)})
        if not has_answer_history:
            conn.exec_driver_sql(
                "ALTER TABLE clarification_questions DROP COLUMN answer, DROP COLUMN resolution, DROP COLUMN history"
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
        assert migrated.questions[0].answer == ("Monday" if has_answer_history else "")
        assert migrated.questions[0].resolution == ("resolved" if has_answer_history else "open")
        assert migrated.questions[0].history == []
        vague, = migrated.vague_terms
        assert vague.term == "instant"
        assert vague.context == "Add instant search."
        assert vague.start_offset is None and vague.end_offset is None
        assert vague.reason is None and vague.clarification_id is None


def test_postgres_feature_workflow_survives_restart_and_criterion_upgrade(pg_engine, gemini_http, monkeypatch):
    from fastapi.testclient import TestClient

    from app.main import create_app
    from .conftest import authenticate
    from .test_definition_of_done import attach, draft, generate, transition
    from .test_scope_history import baseline
    from .test_simulation import act, brief, candidate, generate as simulate

    settings = Settings(_env_file=None)
    monkeypatch.setattr("app.main.create_database_engine", lambda _: pg_engine)
    with TestClient(create_app(settings)) as client:
        authenticate(client)
        headers = {"Authorization": client.headers["Authorization"]}
        data = brief(client, gemini_http)
        scope, version_one = baseline(client, data)
        _, _, simulator = candidate(client, data)
        simulation = simulate(client, gemini_http, simulator).json()
        choice = simulation["interpretations"][0]["id"]
        answer = "Display 6 project cards in a static grid."
        simulation = act(client, simulator, simulation, "select", interpretation_id=choice).json()
        simulation = act(client, simulator, simulation, "record_answer", client_answer=answer).json()
        resolved = act(client, simulator, simulation, "resolve")
        assert resolved.status_code == 200, resolved.text
        link = resolved.json()["scope_review"]
        submission = f"{scope}/submissions/{link['submission_id']}"
        approval = client.patch(f"{submission}/changes/{link['change_id']}",
                                json={"decision": "approved", "expected_version": 1})
        assert approval.status_code == 200, approval.text
        version_two = client.get(scope + "/versions/2").json()
        assert version_two["requirements"][0]["interpretation_decisions"][0]["interpretation_id"] == choice

        criteria = scope.removesuffix("/scope") + "/definition-of-done/criteria"
        generated = generate(client, gemini_http, criteria, version_two["requirements"][0], 2, criteria=[draft(answer)])
        assert generated.status_code == 200, generated.text
        row, = generated.json()["criteria"]
        assert row["supporting_evidence"]["source_id"] == link["submission_id"]
        row = transition(client, criteria, row, "approve_definition").json()
        row = transition(client, criteria, row, "start").json()
        row = attach(client, criteria, row, notes="Six visible cards.").json()
        row = transition(client, criteria, row, "submit").json()
        row = transition(client, criteria, row, "approve").json()
        assert row["status"] == "passed"
        analysis_path = f"/api/analyses/{data['analysis_id']}"
        detail = client.get(analysis_path).json()
        assert any(
            question["answer"] == answer and question["resolution"] == "resolved"
            for question in detail["questions"]
        )
        markdown_response = client.get(analysis_path + "/export")
        assert markdown_response.status_code == 200
        markdown = markdown_response.text
        assert "## Resolved clarification answers" in markdown
        assert answer in markdown
        assert "## Approved scope (Version 2)" in markdown
        assert "## Definition of Done" in markdown
        assert "Evidence (1): Gallery test run" in markdown
        saved = {
            analysis_path: detail,
            simulator: client.get(simulator).json(),
            submission: approval.json(),
            scope + "/versions/1": version_one,
            scope + "/versions/latest": version_two,
            criteria: [row],
        }

    with TestClient(create_app(settings), headers=headers) as restarted:
        for path, expected in saved.items():
            response = restarted.get(path)
            assert response.status_code == 200, response.text
            assert response.json() == expected
        exported = restarted.get(analysis_path + "/export")
        assert exported.status_code == 200
        assert exported.text == markdown

    # Simulate the earlier schema in this test's isolated schema only.
    with pg_engine.begin() as conn:
        conn.exec_driver_sql("ALTER TABLE verification_criteria DROP COLUMN supporting_evidence")
    migrate(pg_engine, initialize=True)
    saved[criteria] = [{**row, "supporting_evidence": None}]
    with TestClient(create_app(settings), headers=headers) as upgraded:
        for path, expected in saved.items():
            response = upgraded.get(path)
            assert response.status_code == 200, response.text
            assert response.json() == expected
