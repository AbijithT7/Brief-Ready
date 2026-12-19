from collections.abc import Sequence
from contextlib import nullcontext
from uuid import UUID
from datetime import datetime, timezone
import re
import hashlib
from sqlalchemy.exc import IntegrityError

from sqlalchemy import delete, select, update
from sqlalchemy.orm import Session, selectinload

from ..config import Settings
from ..enums import UserStatus
from ..models import Analysis, ClarificationQuestion, ExtractedItem
from ..schemas.analysis import (
    AnalysisRequest, ItemUpdate, ProjectUpdate, QuestionUpdate, has_valid_answer_text,
)
from .extraction import build_analysis
from .providers import extract_requirements


_analysis_query = select(Analysis).options(
    selectinload(Analysis.items),
    selectinload(Analysis.vague_terms),
    selectinload(Analysis.questions),
)


def create_analysis(session: Session, request: AnalysisRequest, settings: Settings) -> Analysis:
    owner = session.info.get("owner")
    scoped = _analysis_query.where(Analysis.owner == owner)
    key_parts = [owner or "", request.project_name.strip(), request.source_text.strip(), request.project_type]
    if request.analysis_depth != "quick":
        key_parts.append(request.analysis_depth)
    request_key = hashlib.sha256("\0".join(key_parts).encode()).hexdigest()
    existing = session.scalar(
        scoped.where(Analysis.request_key == request_key)
    )
    if existing is None and request.analysis_depth == "quick":
        existing = session.scalar(scoped.where(
            Analysis.request_key.is_(None),
            Analysis.project_name == request.project_name.strip(),
            Analysis.source_text == request.source_text,
            Analysis.project_type == request.project_type,
        ))
    if existing:
        return get_analysis(session, existing.analysis_id)
    session.rollback()
    context = {"project_type": request.project_type} if request.project_type else {}
    if request.analysis_depth != "quick":
        context["analysis_depth"] = request.analysis_depth
    draft = extract_requirements(request.source_text, settings, **context)
    analysis = build_analysis(request, draft)
    analysis.owner = owner
    analysis.request_key = request_key
    # The parent and all extracted records commit together.
    try:
        with session.begin():
            session.add(analysis)
    except IntegrityError:
        session.rollback()
        existing = session.scalar(scoped.where(Analysis.request_key == analysis.request_key))
        if existing is None:
            raise
        return existing
    return analysis


def list_analyses(session: Session, *, limit: int = 50, offset: int = 0) -> Sequence[Analysis]:
    query = (
        _analysis_query.where(Analysis.owner == session.info.get("owner")).order_by(Analysis.project_name, Analysis.analysis_id)
        .limit(limit).offset(offset)
    )
    return session.scalars(query).all()


def get_analysis(session: Session, analysis_id: UUID) -> Analysis | None:
    return session.scalar(_analysis_query.where(Analysis.analysis_id == analysis_id))


def update_item(session: Session, item_id: UUID, patch: ItemUpdate) -> ExtractedItem | None:
    from .deliverables import generate as generate_deliverables

    changes = patch.model_dump(exclude_unset=True)
    if "description" in changes:
        changes["edited_description"] = changes.pop("description")

    statement = (
        update(ExtractedItem)
        .where(ExtractedItem.id == item_id)
        .values(**changes)
        .returning(ExtractedItem)
    )
    with session.begin():
        if not lock_project(
            session, select(ExtractedItem.analysis_id).where(ExtractedItem.id == item_id).scalar_subquery(),
        ):
            return None
        item = session.scalar(statement)
        if item:
            analysis = session.scalar(
                _analysis_query.execution_options(populate_existing=True).where(
                    Analysis.analysis_id == item.analysis_id
                )
            )
            if analysis is not None:
                analysis.checklist = generate_deliverables(analysis)
                analysis.updated_at = datetime.now(timezone.utc).isoformat()
                item = next((row for row in analysis.items if row.id == item.id), item)
        return item


def lock_project(session: Session, analysis_id) -> bool:
    # Start with a write to serialize PostgreSQL reviews and SQLite writers.
    return bool(session.execute(
        update(Analysis).where(
            Analysis.analysis_id == analysis_id, Analysis.owner == session.info.get("owner"),
        ).values(updated_at=Analysis.updated_at)
    ).rowcount)


def update_question(
    session: Session, question_id: UUID, patch: QuestionUpdate, *, project_locked: bool = False,
    preserve_answer: bool = False,
) -> ClarificationQuestion | None:
    with nullcontext() if project_locked else session.begin():
        if not project_locked and not lock_project(
            session, select(ClarificationQuestion.analysis_id).where(
                ClarificationQuestion.id == question_id
            ).scalar_subquery(),
        ):
            return None
        question = session.scalar(
            select(ClarificationQuestion)
            .options(
                selectinload(ClarificationQuestion.analysis).selectinload(Analysis.items),
                selectinload(ClarificationQuestion.analysis).selectinload(Analysis.questions),
                selectinload(ClarificationQuestion.related_item),
            )
            .where(ClarificationQuestion.id == question_id)
        )
        if question is None:
            return None
        now = datetime.now(timezone.utc).isoformat()
        if patch.user_status is not None:
            question.user_status = patch.user_status
        if patch.answer is None and patch.resolution is None:
            question.analysis.updated_at = now
            return question

        prev_answer = question.answer or ""
        prev_resolution = question.resolution or "open"
        if patch.answer is not None:
            question.answer = patch.answer if preserve_answer else patch.answer.strip()
        if patch.resolution is not None:
            question.resolution = patch.resolution
        if question.resolution == "resolved":
            if not has_valid_answer_text(question.answer):
                raise ValueError("An answer is required to resolve a question")
            from .vagueness import find_subjective_phrases

            answer_text = question.answer.strip()
            ambiguous_words = re.search(
                r"\b(?:maybe|perhaps|unsure|tbd|tba|tbc|not sure|don['’]?t know|undecided|"
                r"pending|probably|possibly|approximately|roughly|around|soon|later|"
                r"eventually|depends|flexible|not yet|unclear|whatever)\b",
                answer_text,
                re.I,
            )
            has_concrete_value = bool(re.search(r"\d", answer_text))
            choice_question = bool(re.match(
                r"^(?:which|who|should (?:we|the))\b", question.question, re.I,
            ))
            named_choice = choice_question and bool(re.fullmatch(r"[A-Z][\w.-]+", answer_text))
            binary_question = bool(re.match(r"^(?:should|can|is|are|do|does|will|would)\b", question.question, re.I))
            acknowledgement = re.fullmatch(
                r"(?:yes(?:,? please)?|no(?:,? thanks)?|ok(?:ay)?|sounds good|as discussed)[.! ]*",
                answer_text, re.I,
            )
            yes_no = binary_question and bool(acknowledgement)
            too_short = len(answer_text.split()) < 2 and not (has_concrete_value or named_choice or yes_no)
            asks_quantity = bool(re.match(r"^how (?:many|much|long)\b", question.question, re.I))
            written_quantity = re.search(
                r"\b(?:none|zero|one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|"
                r"\w*teen|twenty|thirty|forty|fifty|sixty|seventy|eighty|ninety|hundred|thousand)\b",
                answer_text, re.I,
            )
            ambiguous = (
                too_short
                or "?" in answer_text
                or bool(acknowledgement and not binary_question)
                or bool(asks_quantity and not (has_concrete_value or written_quantity))
                or bool(ambiguous_words)
                or (not has_concrete_value and bool(find_subjective_phrases(answer_text)))
            )
            if ambiguous:
                question.resolution = "open"
        question.history = [*(question.history or []), {
            "answer": question.answer, "resolution": question.resolution, "at": now}]
        # Keep original wording and human edits separate from structured clarification answers.
        if (
            question.related_item
            and (question.answer != prev_answer or question.resolution != prev_resolution)
            and question.related_item.user_status != UserStatus.rejected
        ):
            question.related_item.user_status = UserStatus.pending
        from .deliverables import generate as generate_deliverables
        question.analysis.checklist = generate_deliverables(question.analysis)
        question.analysis.updated_at = now
        return question


def update_project(session: Session, analysis_id: UUID, patch: ProjectUpdate) -> Analysis | None:
    with session.begin():
        analysis = session.scalar(_analysis_query.where(Analysis.analysis_id == analysis_id))
        if analysis is None:
            return None
        if patch.project_name is not None:
            analysis.project_name = patch.project_name.strip()
        if patch.checklist is not None:
            valid = {str(item.id) for item in analysis.items}
            if any(str(ref) not in valid for row in patch.checklist for ref in row.requirement_ids):
                raise ValueError("Checklist references an unknown requirement.")
            previous = {row["id"]: row for row in analysis.checklist or []}
            rows = [row.model_dump(mode="json") for row in patch.checklist]
            for row in rows:
                prior = previous.get(row["id"])
                if prior and not row.get("manual"):
                    row["edited"] = bool(
                        row.get("edited")
                        or prior.get("edited")
                        or row["description"] != prior["description"]
                        or row["category"] != prior.get("category", "General")
                    )
            new_ids = {row["id"] for row in rows}
            dismissed = [
                entry
                for entry in (analysis.dismissed_deliverables or [])
                if not (isinstance(entry, dict) and entry.get("id") in new_ids)
            ]
            known_dismissed_ids = {
                entry["id"] for entry in dismissed if isinstance(entry, dict) and entry.get("id")
            }
            for prev_id, prior in previous.items():
                if not prior.get("manual") and prev_id not in new_ids and prev_id not in known_dismissed_ids:
                    dismissed.append({
                        "id": prev_id,
                        "requirement_ids": [str(ref) for ref in prior.get("requirement_ids", [])],
                        "description": prior.get("description", ""),
                    })
                    known_dismissed_ids.add(prev_id)
            analysis.dismissed_deliverables = dismissed
            analysis.checklist = rows
            analysis.checklist_initialized = True
        analysis.updated_at = datetime.now(timezone.utc).isoformat()
        return analysis


def regenerate_deliverables(
    session: Session, analysis_id: UUID, *, reset_dismissed: bool = False,
) -> Analysis | None:
    from .deliverables import generate as generate_deliverables

    with session.begin():
        analysis = session.scalar(_analysis_query.where(Analysis.analysis_id == analysis_id))
        if analysis is None:
            return None
        if reset_dismissed:
            analysis.dismissed_deliverables = []
        analysis.checklist = generate_deliverables(analysis)
        analysis.checklist_initialized = True
        analysis.updated_at = datetime.now(timezone.utc).isoformat()
        return analysis


def delete_analysis(session: Session, analysis_id: UUID) -> bool:
    statement = delete(Analysis).where(Analysis.analysis_id == analysis_id)
    with session.begin():
        # SQLite's foreign keys cascade this deletion to the three child tables.
        return session.execute(statement).rowcount == 1
