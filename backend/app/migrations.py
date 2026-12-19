"""Additive, repeatable upgrades. Legacy dates remain explicitly unknown."""
import json
from types import SimpleNamespace

from sqlalchemy import JSON, bindparam, inspect, text

from .models import AmbiguitySimulation, Base, ScopeSubmission, ScopeVersion, VerificationCriterion
from .services.deliverables import generate


def _parse_json(value, default):
    if value is None:
        return default
    if isinstance(value, (list, dict)):
        return value
    if isinstance(value, str):
        try:
            return json.loads(value)
        except ValueError:
            return default
    return default


def _clean_legacy_clarification_text(connection) -> None:
    """Strip legacy injected clarification blocks from edited_description safely."""
    rows = connection.execute(
        text(
            "SELECT id, original_description, edited_description "
            "FROM extracted_items WHERE edited_description LIKE :pattern"
        ),
        {"pattern": "%\nClarification answers:%"},
    ).fetchall()
    for row_id, original_desc, edited_desc in rows:
        if edited_desc is None:
            continue
        cleaned = edited_desc.split("\nClarification answers:", 1)[0].strip()
        next_edited = None if (not cleaned or cleaned == original_desc) else cleaned
        connection.execute(
            text("UPDATE extracted_items SET edited_description = :val WHERE id = :row_id"),
            {"val": next_edited, "row_id": row_id},
        )


def _backfill_legacy_checklists(connection) -> None:
    """Backfill initial generated deliverables once for pre-migration saved projects."""
    legacy_rows = connection.execute(
        text(
            "SELECT analysis_id, checklist, dismissed_deliverables "
            "FROM analyses WHERE checklist_initialized = FALSE"
        )
    ).fetchall()
    for raw_aid, raw_checklist, raw_dismissed in legacy_rows:
        checklist = _parse_json(raw_checklist, [])
        dismissed = _parse_json(raw_dismissed, [])
        if not any(not row.get("manual") for row in checklist) and not dismissed:
            item_rows = connection.execute(
                text(
                    "SELECT id, category, original_description, edited_description, "
                    "status, evidence_quote, user_status "
                    "FROM extracted_items WHERE analysis_id = :aid"
                ),
                {"aid": raw_aid},
            ).fetchall()
            question_rows = connection.execute(
                text(
                    "SELECT id, question, answer, resolution, history, priority, related_item_id "
                    "FROM clarification_questions WHERE analysis_id = :aid"
                ),
                {"aid": raw_aid},
            ).fetchall()
            items_by_id = {}
            items = []
            for iid, cat, orig, edited, status, quote, user_status in item_rows:
                raw_desc = orig if edited is None else edited
                desc = raw_desc.split("\nClarification answers:", 1)[0].strip() if "\nClarification answers:" in raw_desc else raw_desc
                item_obj = SimpleNamespace(
                    id=iid,
                    category=cat,
                    description=desc,
                    status=str(status).lower() if status is not None else "confirmed",
                    evidence_quote=quote,
                    user_status=str(user_status).lower() if user_status is not None else "pending",
                )
                items.append(item_obj)
                items_by_id[str(iid)] = item_obj
            questions = [
                SimpleNamespace(
                    id=qid,
                    question=q_text,
                    answer=ans or "",
                    resolution=res or "open",
                    history=_parse_json(hist, []),
                    priority=str(prio) if prio is not None else "P2",
                    related_item_id=rel_id,
                    related_item=items_by_id.get(str(rel_id)) if rel_id is not None else None,
                )
                for qid, q_text, ans, res, hist, prio, rel_id in question_rows
            ]
            pseudo = SimpleNamespace(
                analysis_id=raw_aid,
                checklist=checklist,
                dismissed_deliverables=dismissed,
                items=items,
                questions=questions,
            )
            generated = generate(pseudo)
            if any(not row.get("manual") for row in generated):
                stmt = text(
                    "UPDATE analyses SET checklist = :checklist, checklist_initialized = TRUE "
                    "WHERE analysis_id = :aid"
                ).bindparams(bindparam("checklist", type_=JSON))
                connection.execute(stmt, {"checklist": generated, "aid": raw_aid})
                continue
        connection.execute(
            text("UPDATE analyses SET checklist_initialized = TRUE WHERE analysis_id = :aid"),
            {"aid": raw_aid},
        )


def migrate(engine, *, initialize=False):
    additions = {
        "analyses": {
            "owner": "VARCHAR",
            "request_key": "VARCHAR",
            "project_type": "VARCHAR NOT NULL DEFAULT 'Website'",
            "created_at": "VARCHAR NOT NULL DEFAULT ''",
            "updated_at": "VARCHAR NOT NULL DEFAULT ''",
            "checklist": "JSON NOT NULL DEFAULT '[]'",
            "dismissed_deliverables": "JSON NOT NULL DEFAULT '[]'",
            "checklist_initialized": "BOOLEAN NOT NULL DEFAULT FALSE",
        },
        "extracted_items": {
            "revision_context": "JSON",
        },
        "clarification_questions": {
            "answer": "TEXT NOT NULL DEFAULT ''",
            "resolution": "VARCHAR NOT NULL DEFAULT 'open'",
            "history": "JSON NOT NULL DEFAULT '[]'",
        },
        "vague_terms": {
            "start_offset": "INTEGER",
            "end_offset": "INTEGER",
            "reason": "TEXT",
            "clarification_id": "VARCHAR",
        },
        "verification_criteria": {
            "supporting_evidence": "JSON",
        },
    }
    with engine.begin() as connection:
        # Serialize startup migrations on PostgreSQL deployments with multiple workers.
        if engine.dialect.name == "postgresql":
            connection.execute(text("SELECT pg_advisory_xact_lock(728391)"))
        elif engine.dialect.name == "sqlite":
            connection.exec_driver_sql("BEGIN IMMEDIATE")
        if initialize:
            Base.metadata.create_all(connection)
        inspector = inspect(connection)
        if not initialize and inspector.has_table("analyses"):
            for model in (ScopeVersion, ScopeSubmission, VerificationCriterion):
                model.__table__.create(connection, checkfirst=True)
        if not initialize and inspector.has_table("clarification_questions"):
            AmbiguitySimulation.__table__.create(connection, checkfirst=True)
        for table, columns in additions.items():
            if not inspector.has_table(table):
                continue
            existing = {c["name"] for c in inspector.get_columns(table)}
            for name, definition in columns.items():
                if name not in existing:
                    connection.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {definition}"))

        connection.execute(text("CREATE INDEX IF NOT EXISTS ix_analyses_owner ON analyses (owner)"))
        connection.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_analyses_request_key ON analyses (request_key)"))

        if inspector.has_table("extracted_items"):
            _clean_legacy_clarification_text(connection)

        if (
            inspector.has_table("analyses")
            and inspector.has_table("extracted_items")
            and inspector.has_table("clarification_questions")
        ):
            _backfill_legacy_checklists(connection)
        elif inspector.has_table("analyses"):
            connection.execute(
                text("UPDATE analyses SET checklist_initialized = TRUE WHERE checklist_initialized = FALSE")
            )
