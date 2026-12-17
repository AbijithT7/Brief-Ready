"""Private structured-output schema shared by Gemini and the server-side validator."""

from typing import Any, Literal, Self

from pydantic import BaseModel, ConfigDict, Field, model_validator
from pydantic.json_schema import SkipJsonSchema

from ..enums import QuestionPriority
from .analysis import NonBlankText


class DraftRecord(BaseModel):
    model_config = ConfigDict(extra="forbid", strict=True)


Category = Literal[
    "requirement", "deliverable", "feature", "deadline", "timeline", "budget",
    "person", "responsibility", "constraint", "dependency", "acceptance_criterion",
    "objective", "preference", "exclusion", "design", "usability", "content",
]


class DraftRequirement(DraftRecord):
    category: Category
    description: NonBlankText


_PRIORITY_BY_IMPACT = {
    "blocker": QuestionPriority.P1,
    "schedule": QuestionPriority.P2,
    "acceptance": QuestionPriority.P3,
    "optional": QuestionPriority.P4,
}


class DraftQuestion(DraftRecord):
    question: NonBlankText
    decision: NonBlankText = Field(description=(
        "Short name of the unanswered decision, including its subject, e.g. 'pilot budget ceiling'. "
        "Reuse it for rewordings of that decision."
    ))
    impact: Literal["blocker", "schedule", "acceptance", "optional"]

    @model_validator(mode="before")
    @classmethod
    def read_priority(cls, data: Any) -> Any:
        # Accept drafts in the previous private format. New generations specify impact.
        if isinstance(data, dict) and "priority" in data and "impact" not in data:
            for impact, priority in _PRIORITY_BY_IMPACT.items():
                if data["priority"] == priority.value:
                    data = dict(data)
                    del data["priority"]
                    data.setdefault("decision", data.get("question"))
                    return {**data, "impact": impact}
        return data

    @property
    def priority(self) -> QuestionPriority:
        return _PRIORITY_BY_IMPACT[self.impact]


class DraftItem(DraftRecord):
    category: Category
    status: Literal["confirmed", "unclear", "missing"]
    summary: NonBlankText | None = Field(default=None, description=(
        "Concise plain-text summary of the requirement or open decision for human review."
    ))
    evidence_quote: str | None = None
    missing_detail: NonBlankText | None = Field(default=None, description=(
        "For a missing item, briefly name the absent information without proposing an answer."
    ))
    conflicting_evidence_quote: str | None = Field(default=None, description=(
        "A second verbatim statement incompatible with this fact about the same subject."
    ))
    questions: list[DraftQuestion] = Field(default_factory=list)
    description: SkipJsonSchema[NonBlankText | None] = None

    @model_validator(mode="before")
    @classmethod
    def discard_model_offsets(cls, data: Any) -> Any:
        if isinstance(data, dict):
            return {k: v for k, v in data.items() if k not in {"start_offset", "end_offset"}}
        return data

    @model_validator(mode="after")
    def require_gap_name(self) -> Self:
        if self.status == "missing" and not (self.missing_detail or self.description):
            raise ValueError("A missing item must name the absent information")
        return self


class DraftVagueTerm(DraftRecord):
    term: NonBlankText
    context: NonBlankText
    question: NonBlankText
    reason: NonBlankText | None = None


class DraftGeneralQuestion(DraftQuestion):
    # Only earlier drafts use positional references. New item questions live on the item.
    related_item_index: SkipJsonSchema[int | None] = Field(default=None, ge=0)


class GeminiExtraction(DraftRecord):
    items: list[DraftItem]
    suggestions: list[DraftRequirement]
    vague_terms: list[DraftVagueTerm]
    questions: list[DraftGeneralQuestion]

    @model_validator(mode="after")
    def validate_question_links(self) -> Self:
        for question in self.questions:
            index = question.related_item_index
            if index is not None and index >= len(self.items):
                raise ValueError("Question references an unknown item")
        return self
