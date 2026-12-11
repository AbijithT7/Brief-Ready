from uuid import UUID

from pydantic import BaseModel, ConfigDict, Field

from ..enums import ItemStatus, QuestionPriority, UserStatus


class AnalysisRequest(BaseModel):
    source_text: str
    project_name: str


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
    user_status: UserStatus


class VagueTermResponse(ORMResponse):
    term: str
    context: str
    question: str


class ClarificationQuestionResponse(ORMResponse):
    id: UUID
    question: str
    priority: QuestionPriority
    related_item_id: UUID | None
    user_status: UserStatus


class AnalysisResponse(ORMResponse):
    analysis_id: UUID
    project_name: str
    items: list[ExtractedItemResponse]
    vague_terms: list[VagueTermResponse]
    questions: list[ClarificationQuestionResponse]


class AnalysisDetail(AnalysisResponse):
    source_text: str
