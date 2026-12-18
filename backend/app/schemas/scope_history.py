from typing import Literal
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from .analysis import ExtractedItemDetail, NonBlankText, ORMResponse


class ScopeMessage(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source_text: NonBlankText


class ScopeReview(BaseModel):
    model_config = ConfigDict(extra="forbid")

    decision: Literal["approved", "rejected"]
    expected_version: int = Field(ge=1, strict=True)


class InterpretationDecision(BaseModel):
    question_id: UUID
    question_revision: int
    interpretation_id: UUID | None
    confirmed_by: str
    confirmed_at: str
    source_submission_id: UUID | None = Field(default=None, exclude_if=lambda value: value is None)


class ScopeRequirement(ExtractedItemDetail):
    source_id: UUID
    interpretation_decisions: list[InterpretationDecision] = Field(
        default_factory=list, exclude_if=lambda value: not value,
    )


class ScopeVersionSummary(ORMResponse):
    analysis_id: UUID
    version: int
    approval_status: Literal["approved"] = "approved"
    approved_at: str
    approved_by: str


class ScopeVersionResponse(ScopeVersionSummary):
    requirements: list[ScopeRequirement]


class ScopeImpact(BaseModel):
    id: str
    kind: Literal["deliverable", "requirement", "dependency", "acceptance_criterion", "project_decision"]
    description: str
    requirement_ids: list[UUID]
    status: Literal["confirmed", "ai_suggested"]


class ScopeEvidence(BaseModel):
    source_id: UUID
    start_offset: int | None
    end_offset: int | None


class ScopeChange(BaseModel):
    id: UUID
    classification: Literal["new", "removed", "replaced", "modified", "unchanged", "contradiction", "uncertain"]
    previous_requirement: ScopeRequirement | None
    proposed_requirement: ScopeRequirement | None
    original_source_quote: str | None
    new_source_quote: str | None
    new_evidence: ScopeEvidence | None
    explanation: str
    impacts: list[ScopeImpact]
    clarification_questions: list[str]
    status: Literal["pending", "unchanged", "approved", "rejected"]
    reviewed_by: str | None
    reviewed_at: str | None
    approved_version: int | None
    clarification_decision: InterpretationDecision | None = Field(
        default=None, exclude_if=lambda value: value is None,
    )


class ScopeSubmissionSummary(ORMResponse):
    id: UUID
    analysis_id: UUID
    base_version: int
    review_version: int
    submitted_at: str
    submitted_by: str


class ScopeSubmissionResponse(ScopeSubmissionSummary):
    source_text: str
    changes: list[ScopeChange]
