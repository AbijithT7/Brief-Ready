from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field, model_validator

from .analysis import ClarificationQuestionResponse, NonBlankText, has_valid_answer_text
from .extraction import DraftRecord


ImpactArea = Literal["functionality", "design", "budget", "timeline", "deliverables"]
ShortText = Annotated[NonBlankText, Field(max_length=140)]
Explanation = Annotated[NonBlankText, Field(max_length=1000)]


class InterpretationImpact(DraftRecord):
    area: ImpactArea
    implication: Explanation = Field(
        description="One concise sentence explaining the practical trade-off in this area."
    )


class InterpretationDraft(DraftRecord):
    title: ShortText = Field(
        description="Short, distinct 3-7 word label summarizing this speculative reading."
    )
    explanation: Explanation = Field(
        description="1-2 concise speculative sentences stating how this reading differs practically from the others."
    )
    implementation: Explanation = Field(
        description="1-2 concise sentences describing only concrete work directly implied by the evidence without adding unrequested features."
    )
    scope_implications: list[InterpretationImpact] = Field(
        min_length=1,
        max_length=3,
        description="1 to 3 concise scope impacts across distinct areas.",
    )
    material_scope_change: bool = Field(
        description="True only if choosing this interpretation materially expands deliverables, timeline, or budget compared to a minimal baseline."
    )
    related_requirement_ids: list[str] = Field(default_factory=list, max_length=12)
    supporting_quote: Explanation = Field(
        description="Exact verbatim fragment from the supplied evidence supporting this reading."
    )


class InterpretationDrafts(DraftRecord):
    interpretations: list[InterpretationDraft] = Field(
        min_length=2,
        max_length=3,
        description="2 to 3 genuinely distinct, concise, evidence-grounded interpretations.",
    )


class SimulationEvidence(BaseModel):
    source_id: UUID
    quote: str
    start_offset: int
    end_offset: int


class Interpretation(BaseModel):
    id: UUID
    title: ShortText
    explanation: Explanation
    implementation: Explanation
    scope_implications: list[InterpretationImpact]
    material_scope_change: bool
    related_requirement_ids: list[UUID]
    evidence: SimulationEvidence
    origin: Literal["ai_suggested"] = "ai_suggested"


class SimulationCandidate(BaseModel):
    question: ClarificationQuestionResponse
    question_revision: int
    requirement_id: UUID | None
    evidence: SimulationEvidence
    has_simulation: bool


class ScopeReviewLink(BaseModel):
    submission_id: UUID
    change_id: UUID
    base_version: int


class SimulationEvent(BaseModel):
    revision: int
    action: str
    by: str
    at: str
    question_revision: int
    interpretation_id: UUID | None = None
    scope_review: ScopeReviewLink | None = None


class SimulationResponse(SimulationCandidate):
    interpretations: list[Interpretation]
    selected_interpretation_id: UUID | None
    status: Literal["open", "selected", "rejected", "awaiting_client", "answer_recorded", "resolved"]
    revision: int
    latest_scope_version: int | None
    scope_review: ScopeReviewLink | None
    history: list[SimulationEvent]


class SimulationUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    action: Literal["select", "reject_all", "request_clarification", "record_answer", "resolve"]
    expected_revision: int = Field(ge=1, strict=True)
    expected_question_revision: int = Field(ge=0, strict=True)
    interpretation_id: UUID | None = None
    client_answer: Annotated[NonBlankText, Field(max_length=10000)] | None = None

    @model_validator(mode="after")
    def validate_action(self) -> Self:
        if (self.action == "select") != (self.interpretation_id is not None):
            raise ValueError("An interpretation ID is required only when selecting an interpretation.")
        if (self.action == "record_answer") != (self.client_answer is not None):
            raise ValueError("A client answer is required only when recording an answer.")
        if self.client_answer is not None and not has_valid_answer_text(self.client_answer):
            raise ValueError("A client answer must contain text.")
        return self
