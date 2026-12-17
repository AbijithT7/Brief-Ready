import pytest
from sqlalchemy import create_engine
from app.migrations import migrate
from app.models import Base
import os

def test_migration_clean_and_existing_db(tmp_path):
    db_path = tmp_path / "test.db"
    db_url = f"sqlite:///{db_path}"
    engine = create_engine(db_url)

    # Test clean DB
    Base.metadata.create_all(engine)
    migrate(engine)

    # Test existing DB (running migration again)
    migrate(engine)
    assert True
