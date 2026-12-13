from __future__ import annotations

from typing import Literal
from uuid import UUID, uuid4

from sqlalchemy import CheckConstraint, Enum, ForeignKey, Text, JSON
from datetime import datetime, timezone
from sqlalchemy.orm import Mapped, mapped_column, relationship

from ..enums import ItemStatus, QuestionPriority, UserStatus
from .base import Base


class Analysis(Base):
    __tablename__ = "analyses"

    analysis_id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    request_key: Mapped[str | None] = mapped_column(unique=True)
    project_name: Mapped[str]
    source_text: Mapped[str] = mapped_column(Text)
    created_at: Mapped[str] = mapped_column(default=lambda: datetime.now(timezone.utc).isoformat())
    updated_at: Mapped[str] = mapped_column(default=lambda: datetime.now(timezone.utc).isoformat())
    checklist: Mapped[list] = mapped_column(JSON, default=list)

    items: Mapped[list[ExtractedItem]] = relationship(
        back_populates="analysis", cascade="all, delete-orphan", passive_deletes=True
    )
    vague_terms: Mapped[list[VagueTerm]] = relationship(
        back_populates="analysis", cascade="all, delete-orphan", passive_deletes=True
    )
    questions: Mapped[list[ClarificationQuestion]] = relationship(
        back_populates="analysis", cascade="all, delete-orphan", passive_deletes=True
    )


class ExtractedItem(Base):
    __tablename__ = "extracted_items"
    __table_args__ = (
        CheckConstraint(
            "(start_offset IS NULL AND end_offset IS NULL) OR "
            "(start_offset IS NOT NULL AND end_offset IS NOT NULL "
            "AND start_offset >= 0 AND end_offset >= start_offset)",
            name="item_evidence_span",
        ),
        CheckConstraint(
            "status != 'confirmed' OR (evidence_quote IS NOT NULL "
            "AND length(trim(evidence_quote)) > 0 "
            "AND start_offset IS NOT NULL AND end_offset IS NOT NULL)",
            name="confirmed_item_has_evidence",
        ),
        CheckConstraint(
            "(evidence_quote IS NULL AND start_offset IS NULL AND end_offset IS NULL) OR "
            "(evidence_quote IS NOT NULL AND length(trim(evidence_quote)) > 0 "
            "AND start_offset IS NOT NULL AND end_offset IS NOT NULL)",
            name="item_evidence_fields_together",
        ),
        CheckConstraint(
            "status NOT IN ('missing', 'suggested') OR "
            "(evidence_quote IS NULL AND start_offset IS NULL AND end_offset IS NULL)",
            name="inferred_item_has_no_evidence",
        ),
    )

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    analysis_id: Mapped[UUID] = mapped_column(
        ForeignKey("analyses.analysis_id", ondelete="CASCADE"), index=True
    )
    category: Mapped[str]
    original_description: Mapped[str] = mapped_column(Text)
    edited_description: Mapped[str | None] = mapped_column(Text)
    status: Mapped[ItemStatus] = mapped_column(Enum(ItemStatus, create_constraint=True))
    evidence_quote: Mapped[str | None] = mapped_column(Text)
    start_offset: Mapped[int | None]
    end_offset: Mapped[int | None]
    user_status: Mapped[UserStatus] = mapped_column(
        Enum(UserStatus, create_constraint=True),
        default=UserStatus.pending,
        server_default=UserStatus.pending.value,
    )
    analysis: Mapped[Analysis] = relationship(back_populates="items")

    @property
    def description(self) -> str:
        """Return the current wording while keeping the original extraction available."""
        if self.edited_description is None:
            return self.original_description
        return self.edited_description

    @property
    def evidence_status(self) -> Literal["unverified"] | None:
        if self.status == ItemStatus.unclear and (
            not self.evidence_quote or self.start_offset is None or self.end_offset is None
        ):
            return "unverified"
        return None


class VagueTerm(Base):
    __tablename__ = "vague_terms"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    analysis_id: Mapped[UUID] = mapped_column(
        ForeignKey("analyses.analysis_id", ondelete="CASCADE"), index=True
    )
    term: Mapped[str]
    context: Mapped[str] = mapped_column(Text)
    question: Mapped[str] = mapped_column(Text)
    start_offset: Mapped[int | None]
    end_offset: Mapped[int | None]
    reason: Mapped[str | None] = mapped_column(Text)
    clarification_id: Mapped[str | None]
    analysis: Mapped[Analysis] = relationship(back_populates="vague_terms")


class ClarificationQuestion(Base):
    __tablename__ = "clarification_questions"

    id: Mapped[UUID] = mapped_column(primary_key=True, default=uuid4)
    analysis_id: Mapped[UUID] = mapped_column(
        ForeignKey("analyses.analysis_id", ondelete="CASCADE"), index=True
    )
    question: Mapped[str] = mapped_column(Text)
    answer: Mapped[str] = mapped_column(Text, default="")
    resolution: Mapped[str] = mapped_column(default="open")
    history: Mapped[list] = mapped_column(JSON, default=list)
    priority: Mapped[QuestionPriority] = mapped_column(
        Enum(QuestionPriority, create_constraint=True)
    )
    related_item_id: Mapped[UUID | None] = mapped_column(
        ForeignKey("extracted_items.id", ondelete="SET NULL")
    )
    user_status: Mapped[UserStatus] = mapped_column(
        Enum(UserStatus, create_constraint=True),
        default=UserStatus.pending,
        server_default=UserStatus.pending.value,
    )
    analysis: Mapped[Analysis] = relationship(back_populates="questions")
    related_item: Mapped[ExtractedItem | None] = relationship()
