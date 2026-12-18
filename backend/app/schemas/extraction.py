"""Private structured-output schema shared by Gemini and the server-side validator."""

import re
from typing import Any, Literal, Self, get_args

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator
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

_CATEGORIES = frozenset(get_args(Category))
_ITEM_STATUSES = frozenset({"confirmed", "unclear", "missing"})
_MISSING_CATEGORY_HINTS = (
    ("budget", re.compile(
        r"\b(?:budget|cost|price|pricing|spend|spending|funding|fee|fees|amount|invoice)\b", re.I,
    )),
    ("deadline", re.compile(
        r"\b(?:deadline|due|delivery date|target date|launch date|timeline|schedule|date|when)\b", re.I,
    )),
    ("acceptance_criterion", re.compile(
        r"\b(?:acceptance|criteria|criterion|sign[- ]?off|qa|quality|test|metric|definition of done)\b", re.I,
    )),
    ("dependency", re.compile(
        r"\b(?:access|asset|supplier|account|credential|logo|file|api|integration|prerequisite|dependency|source)\b",
        re.I,
    )),
    ("content", re.compile(
        r"\b(?:copy|content|imagery|images?|audience|message|text|photograph|photo)\b", re.I,
    )),
    ("requirement", re.compile(
        r"\b(?:number|quantity|volume|count|how many|listings?|entries|records?)\b", re.I,
    )),
)


def _infer_missing_category(text: str) -> str:
    for category, pattern in _MISSING_CATEGORY_HINTS:
        if pattern.search(text):
            return category
    return "requirement"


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
        if not isinstance(data, dict):
            return data
        data = {k: v for k, v in data.items() if k not in {"start_offset", "end_offset"}}
        category = data.get("category")
        status = data.get("status")
        # Some providers without schema-enforced output put a status word in
        # category, or swap the two fields. Repair only those unambiguous field
        # confusions; unknown enum values still fail validation below.
        if category == "missing":
            if status in _CATEGORIES:
                data["category"], data["status"] = status, "missing"
            else:
                text = " ".join(
                    str(data.get(key) or "")
                    for key in ("missing_detail", "summary", "description", "evidence_quote")
                )
                data["category"] = _infer_missing_category(text)
                if status not in _ITEM_STATUSES:
                    data["status"] = "missing"
        elif category in {"confirmed", "unclear"} and status in _CATEGORIES:
            data["category"], data["status"] = status, category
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


class ScopeComparison(DraftRecord):
    quote: NonBlankText
    previous_id: NonBlankText | None = None
    classification: Literal["new", "unchanged", "removed", "replaced", "modified", "contradiction", "uncertain"]
    proposed_description: NonBlankText | None = None
    affected_ids: list[str] = Field(default_factory=list)

    @field_validator("previous_id", "proposed_description", mode="before")
    @classmethod
    def _blank_optional_to_none(cls, value: Any) -> Any:
        if isinstance(value, str) and not value.strip():
            return None
        return value

    @field_validator("proposed_description")
    @classmethod
    def _check_proposed_description_length(cls, value: str | None) -> str | None:
        if value is not None and len(value) > 10000:
            raise ValueError("proposed_description exceeds maximum length of 10000")
        return value

    @field_validator("affected_ids")
    @classmethod
    def _check_affected_ids_count(cls, value: list[str]) -> list[str]:
        if len(value) > 30:
            raise ValueError("affected_ids exceeds maximum length of 30")
        return value


class ScopeExtraction(GeminiExtraction):
    scope_comparisons: list[ScopeComparison] = Field(default_factory=list)

    @field_validator("scope_comparisons")
    @classmethod
    def _check_scope_comparisons_count(cls, value: list[ScopeComparison]) -> list[ScopeComparison]:
        if len(value) > 200:
            raise ValueError("scope_comparisons exceeds maximum length of 200")
        return value
