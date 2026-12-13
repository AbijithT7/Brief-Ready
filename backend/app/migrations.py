"""Additive, repeatable upgrades. Legacy dates remain explicitly unknown."""
from sqlalchemy import inspect, text


def migrate(engine):
    additions = {
        "analyses": {"request_key": "VARCHAR","created_at": "VARCHAR NOT NULL DEFAULT ''", "updated_at": "VARCHAR NOT NULL DEFAULT ''", "checklist": "JSON NOT NULL DEFAULT '[]'"},
        "clarification_questions": {"answer": "TEXT NOT NULL DEFAULT ''", "resolution": "VARCHAR NOT NULL DEFAULT 'open'", "history": "JSON NOT NULL DEFAULT '[]'"},
        "vague_terms": {"start_offset": "INTEGER", "end_offset": "INTEGER", "reason": "TEXT", "clarification_id": "VARCHAR"},
    }
    with engine.begin() as connection:
        # Serialize startup migrations on PostgreSQL deployments with multiple workers.
        if engine.dialect.name == "postgresql":
            connection.execute(text("SELECT pg_advisory_xact_lock(728391)"))
        inspector = inspect(connection)
        for table, columns in additions.items():
            if not inspector.has_table(table):
                continue
            existing = {c["name"] for c in inspector.get_columns(table)}
            for name, definition in columns.items():
                if name not in existing:
                    connection.execute(text(f"ALTER TABLE {table} ADD COLUMN {name} {definition}"))

        connection.execute(text("CREATE UNIQUE INDEX IF NOT EXISTS ix_analyses_request_key ON analyses (request_key)"))
