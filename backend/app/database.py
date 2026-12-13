from collections.abc import Iterator
import os
from sqlite3 import Connection

from fastapi import Request
from sqlalchemy import Engine, create_engine, event
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session
from sqlalchemy.pool import NullPool, StaticPool


def _normalize_database_url(database_url: str) -> str:
    """Use psycopg 3 for the PostgreSQL URLs supplied by Render."""
    if database_url.startswith("postgres://"):
        return "postgresql+psycopg://" + database_url.removeprefix("postgres://")
    if database_url.startswith("postgresql://"):
        return "postgresql+psycopg://" + database_url.removeprefix("postgresql://")
    return database_url


def create_database_engine(database_url: str) -> Engine:
    url = make_url(_normalize_database_url(database_url))
    sqlite = url.get_backend_name() == "sqlite"
    options = {}
    if sqlite:
        options["connect_args"] = {"check_same_thread": False}
        # An in-memory database must share one connection across request threads.
        if url.database in (None, "", ":memory:"):
            options["poolclass"] = StaticPool
    else:
        options["pool_pre_ping"] = True
        # Avoid holding pooled PostgreSQL sockets across frozen Vercel serverless invocations.
        if os.environ.get("VERCEL"):
            options["poolclass"] = NullPool
    engine = create_engine(url, **options)

    if sqlite:
        @event.listens_for(engine, "connect")
        def enable_foreign_keys(connection: Connection, _record: object) -> None:
            # SQLite requires this on each connection for cascading deletes to work.
            connection.execute("PRAGMA foreign_keys=ON").close()

    return engine


def get_session(request: Request) -> Iterator[Session]:
    with Session(request.app.state.engine, expire_on_commit=False) as session:
        yield session
