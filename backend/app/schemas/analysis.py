from typing import Annotated, Literal, Self
from uuid import UUID

from pydantic import (
    MISSING, AfterValidator, BaseModel, ConfigDict, Field, field_validator, model_validator,
)

from ..enums import ItemStatus, QuestionPriority, UserStatus


def _require_text(value: str) -> str:
    if not value.strip():
        raise ValueError("Text cannot be blank")
    # Evidence offsets refer to the input with its original whitespace.
    return value


NonBlankText = Annotated[str, Field(min_length=1), AfterValidator(_require_text)]


class AnalysisRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")

    source_text: NonBlankText
    project_name: Annotated[NonBlankText, Field(max_length=200)]


class ItemUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid", json_schema_extra={"minProperties": 1})

    # Either field can be omitted. Explicit JSON null is invalid for both.
    description: Annotated[NonBlankText, Field(max_length=10_000)] | MISSING = MISSING
    user_status: UserStatus | MISSING = MISSING

    @model_validator(mode="after")
    def require_change(self) -> Self:
        if not self.model_fields_set:
            raise ValueError("Provide a description or user_status to update")
        return self


class QuestionUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    user_status: UserStatus | None = None
    answer: str | None = Field(default=None, max_length=10000)
    resolution: Literal["open", "resolved", "skipped"] | None = None

    @model_validator(mode="after")
    def validate_patch(self):
        if not self.model_fields_set or any(getattr(self, key) is None for key in self.model_fields_set):
            raise ValueError("Provide a non-null answer, resolution or review status")
        if self.resolution == "resolved" and self.answer is not None and not self.answer.strip():
            raise ValueError("An answer is required to resolve a question")
        return self


class ChecklistItem(BaseModel):
    id: str = Field(max_length=100)
    description: Annotated[NonBlankText, Field(max_length=10000)]
    category: str = Field(default="General", max_length=100)
    requirement_ids: list[UUID] = Field(default_factory=list)
    completed: bool = False
    manual: bool = False
    edited: bool = False
    status: Literal["draft", "approved"] = "draft"


class ProjectUpdate(BaseModel):
    project_name: Annotated[NonBlankText, Field(max_length=200)] | None = None
    checklist: list[ChecklistItem] | None = Field(default=None, max_length=1000)


class ORMResponse(BaseModel):
    # Read fields directly from SQLAlchemy rows and their relationships.
    model_config = ConfigDict(from_attributes=True)


class ExtractedItemResponse(ORMResponse):
    id: UUID
    category: str
    description: str
    status: ItemStatus
    evidence_quote: str | None
    start_offset: int | None = Field(ge=0)
    end_offset: int | None = Field(ge=0)
    evidence_status: Literal["unverified"] | None = Field(
        default=None, exclude_if=lambda value: value is None
    )
    user_status: UserStatus


class ExtractedItemDetail(ExtractedItemResponse):
    original_description: str


class VagueTermResponse(ORMResponse):
    term: str
    context: str
    question: str
    start_offset: int | None = Field(default=None, exclude_if=lambda value: value is None)
    end_offset: int | None = Field(default=None, exclude_if=lambda value: value is None)
    reason: str | None = Field(default=None, exclude_if=lambda value: value is None)
    clarification_id: str | None = Field(default=None, exclude_if=lambda value: value is None)


class ClarificationQuestionResponse(ORMResponse):
    id: UUID
    question: str
    priority: QuestionPriority
    related_item_id: UUID | None
    user_status: UserStatus
    answer: str = ""
    resolution: str = "open"
    history: list = Field(default_factory=list)


class AnalysisResponse(ORMResponse):
    analysis_id: UUID
    project_name: str
    created_at: str = ""
    updated_at: str = ""
    checklist: list = Field(default_factory=list)
    items: list[ExtractedItemResponse]
    vague_terms: list[VagueTermResponse]
    questions: list[ClarificationQuestionResponse]

    @field_validator("questions")
    @classmethod
    def order_questions(
        cls, questions: list[ClarificationQuestionResponse]
    ) -> list[ClarificationQuestionResponse]:
        return sorted(questions, key=lambda question: question.priority.value)


class AnalysisDetail(AnalysisResponse):
    source_text: str
    items: list[ExtractedItemDetail]
