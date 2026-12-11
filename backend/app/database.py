from collections.abc import Iterator
from sqlite3 import Connection

from fastapi import Request
from sqlalchemy import Engine, create_engine, event
from sqlalchemy.engine import make_url
from sqlalchemy.orm import Session
from sqlalchemy.pool import StaticPool


def create_database_engine(database_url: str) -> Engine:
    url = make_url(database_url)
    # An in-memory database must share one connection across request threads.
    pool = StaticPool if url.database in (None, "", ":memory:") else None
    engine = create_engine(url, connect_args={"check_same_thread": False}, poolclass=pool)

    @event.listens_for(engine, "connect")
    def enable_foreign_keys(connection: Connection, _record: object) -> None:
        # SQLite requires this on each connection for cascading deletes to work.
        connection.execute("PRAGMA foreign_keys=ON").close()

    return engine


def get_session(request: Request) -> Iterator[Session]:
    with Session(request.app.state.engine, expire_on_commit=False) as session:
        yield session
