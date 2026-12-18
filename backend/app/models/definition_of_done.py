from uuid import UUID, uuid4

from sqlalchemy import ForeignKeyConstraint, Index, JSON, Text
from sqlalchemy.orm import Mapped, mapped_column

from .base import Base


class VerificationCriterion(Base):
    __tablename__ = "verification_criteria"
    __table_args__ = (
        ForeignKeyConstraint(
            ["analysis_id", "scope_version"], ["scope_versions.analysis_id", "scope_versions.version"],
            ondelete="CASCADE",
        ),
        Index("ix_verification_criteria_project_requirement", "analysis_id", "requirement_id", "scope_version"),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    analysis_id: Mapped[UUID]
    requirement_id: Mapped[UUID]
    scope_version: Mapped[int]
    deliverable_ids: Mapped[list] = mapped_column(JSON)
    title: Mapped[str]
    verification_steps: Mapped[str] = mapped_column(Text)
    expected_result: Mapped[str] = mapped_column(Text)
    supporting_evidence: Mapped[dict | None] = mapped_column(JSON)
    status: Mapped[str] = mapped_column(default="not_started")
    revision: Mapped[int] = mapped_column(default=1)
    created_at: Mapped[str]
    created_by: Mapped[str]
    evidence: Mapped[list] = mapped_column(JSON, default=list)
    history: Mapped[list] = mapped_column(JSON, default=list)
    scope_impact: Mapped[dict | None] = mapped_column(JSON)
    affected_in_version: Mapped[int | None]
