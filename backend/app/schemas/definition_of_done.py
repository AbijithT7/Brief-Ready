from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import AfterValidator, BaseModel, ConfigDict, Field, HttpUrl, model_validator

from .analysis import NonBlankText, ORMResponse
from .extraction import DraftRecord
from .scope_history import ScopeRequirement


CriterionStatus = Literal["not_started", "in_progress", "needs_review", "passed", "failed"]
CriterionAction = Literal["edit_definition", "approve_definition", "start", "submit", "approve", "reject"]
ShortText = Annotated[NonBlankText, Field(max_length=160)]
Procedure = Annotated[NonBlankText, Field(max_length=2000)]


class CriterionDefinition(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)

    title: ShortText
    verification_steps: Procedure
    expected_result: Procedure


class CriterionDraft(CriterionDefinition):
    supporting_quote: Procedure


class CriterionDrafts(DraftRecord):
    criteria: list[CriterionDraft] = Field(max_length=8)
    clarification_needed: Procedure | None = None

    @model_validator(mode="after")
    def has_outcome(self) -> Self:
        if not self.criteria and self.clarification_needed is None:
            raise ValueError("Provide acceptance checks or explain what needs clarification.")
        return self


class GenerateCriteria(BaseModel):
    model_config = ConfigDict(extra="forbid")

    requirement_id: UUID
    expected_scope_version: int = Field(ge=1, strict=True)
    revise_previous: bool = False


def _no_credentials(url: HttpUrl) -> HttpUrl:
    if url.username is not None or url.password is not None:
        raise ValueError("Use an evidence link without embedded credentials.")
    return url


class EvidenceAttachmentRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expected_revision: int = Field(ge=1, strict=True)
    label: ShortText
    notes: Annotated[NonBlankText, Field(max_length=10000)] | None = None
    url: Annotated[HttpUrl, AfterValidator(_no_credentials)] | None = None

    @model_validator(mode="after")
    def has_attachment(self) -> Self:
        if self.notes is None and self.url is None:
            raise ValueError("Provide verification notes or an evidence link.")
        return self


class CriterionUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    expected_revision: int = Field(ge=1, strict=True)
    action: CriterionAction
    note: Procedure | None = None
    definition: CriterionDefinition | None = None

    @model_validator(mode="after")
    def explain_rejection(self) -> Self:
        if (self.action == "edit_definition") != (self.definition is not None):
            raise ValueError("Supply a definition only when editing a proposed criterion.")
        if self.action == "reject" and self.note is None:
            raise ValueError("Explain why the submitted verification failed.")
        return self


class VerificationEvidence(BaseModel):
    id: UUID
    label: str
    notes: str | None
    url: str | None
    attached_by: str
    attached_at: str


class CriterionScopeImpact(BaseModel):
    scope_version: int
    submission_id: UUID
    change_id: UUID
    classification: Literal["modified", "replaced", "removed"]
    approved_by: str
    approved_at: str


class CriterionEvent(BaseModel):
    action: Literal["generate", "revise", "attach_evidence", "scope_changed"] | CriterionAction
    by: str
    at: str
    status: CriterionStatus
    note: str | None = None
    evidence_ids: list[UUID] = Field(default_factory=list)
    scope_impact: CriterionScopeImpact | None = None
    previous_definition: CriterionDefinition | None = Field(default=None, exclude_if=lambda value: value is None)
    definition: CriterionDefinition | None = Field(default=None, exclude_if=lambda value: value is None)
    previous_criterion_id: UUID | None = Field(default=None, exclude_if=lambda value: value is None)


class CriterionDefinitionApproval(BaseModel):
    by: str
    at: str


class CriterionSource(BaseModel):
    kind: Literal["client_message", "approved_clarification"]
    source_id: UUID
    question_id: UUID | None = None
    quote: str
    start_offset: int
    end_offset: int


class CriterionResponse(ORMResponse):
    id: UUID
    analysis_id: UUID
    requirement_id: UUID
    requirement: ScopeRequirement
    scope_version: int
    deliverable_ids: list[str]
    title: str
    verification_steps: str
    expected_result: str
    supporting_evidence: CriterionSource | None
    origin: Literal["ai_suggested", "revision"] = "ai_suggested"
    status: CriterionStatus
    revision: int
    created_at: str
    created_by: str
    evidence: list[VerificationEvidence]
    history: list[CriterionEvent]
    scope_impact: CriterionScopeImpact | None
    definition_approval: CriterionDefinitionApproval | None


class GenerationResponse(BaseModel):
    criteria: list[CriterionResponse]
    clarification_needed: str | None = None
