from uuid import UUID, uuid4

from sqlalchemy import ForeignKey, JSON, Text, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base


class ScopeVersion(Base):
    __tablename__ = "scope_versions"

    analysis_id: Mapped[UUID] = mapped_column(
        ForeignKey("analyses.analysis_id", ondelete="CASCADE"), primary_key=True
    )
    version: Mapped[int] = mapped_column(primary_key=True)
    approved_at: Mapped[str]
    approved_by: Mapped[str]
    requirements: Mapped[list] = mapped_column(JSON)


class ScopeSubmission(Base):
    __tablename__ = "scope_submissions"
    __table_args__ = (UniqueConstraint("analysis_id", "base_version", "source_digest"),)

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    analysis_id: Mapped[UUID] = mapped_column(ForeignKey("analyses.analysis_id", ondelete="CASCADE"))
    base_version: Mapped[int]
    review_version: Mapped[int]
    source_text: Mapped[str] = mapped_column(Text)
    source_digest: Mapped[str] = mapped_column(Text)
    submitted_at: Mapped[str]
    submitted_by: Mapped[str]
    changes: Mapped[list] = mapped_column(JSON)
