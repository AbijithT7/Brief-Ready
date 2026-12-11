from sqlalchemy.orm import DeclarativeBase


class Base(DeclarativeBase):
    """All BriefReady tables share this SQLAlchemy metadata."""
