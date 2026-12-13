from collections.abc import Sequence
import json
from uuid import UUID
from datetime import datetime, timezone
import re
import hashlib
from sqlalchemy.exc import IntegrityError

from sqlalchemy import Text, delete, select, update
from sqlalchemy.orm import Session, selectinload

from ..config import Settings
from ..models import Analysis, ClarificationQuestion, ExtractedItem
from ..schemas.analysis import AnalysisRequest, ItemUpdate, QuestionUpdate
from .extraction import build_analysis
from .providers import extract_requirements


_analysis_query = select(Analysis).options(
    selectinload(Analysis.items),
    selectinload(Analysis.vague_terms),
    selectinload(Analysis.questions),
)


def create_analysis(session: Session, request: AnalysisRequest, settings: Settings) -> Analysis:
    request_key = hashlib.sha256(
        (request.project_name.strip() + "\0" + request.source_text.strip()).encode()
    ).hexdigest()
    existing = session.scalar(
        _analysis_query.where(Analysis.request_key == request_key)
    ) or session.scalar(
        _analysis_query.where(
            Analysis.project_name == request.project_name.strip(),
            Analysis.source_text == request.source_text,
        )
    )
    if existing:
        return get_analysis(session, existing.analysis_id)
    session.rollback()
    draft = extract_requirements(request.source_text, settings)
    analysis = build_analysis(request, draft)
    analysis.request_key = request_key
    # The parent and all extracted records commit together.
    try:
        with session.begin():
            session.add(analysis)
    except IntegrityError:
        session.rollback()
        existing = session.scalar(_analysis_query.where(Analysis.request_key == analysis.request_key))
        if existing is None:
            raise
        return existing
    return analysis


def list_analyses(session: Session, *, limit: int = 50, offset: int = 0) -> Sequence[Analysis]:
    query = (
        _analysis_query.order_by(Analysis.project_name, Analysis.analysis_id)
        .limit(limit).offset(offset)
    )
    return session.scalars(query).all()


def get_analysis(session: Session, analysis_id: UUID) -> Analysis | None:
    analysis = session.scalar(_analysis_query.where(Analysis.analysis_id == analysis_id))
    if analysis is not None and not any(not row.get("manual") for row in analysis.checklist or []):
        from .deliverables import generate

        checklist = generate(analysis)
        if any(not row["manual"] for row in checklist):
            # Backfill briefs saved before automatic generation. Use a conditional
            # write so a checklist saved by another request wins.
            prior = session.scalar(select(Analysis.checklist.cast(Text)).where(
                Analysis.analysis_id == analysis_id
            ))
            if prior is None or json.loads(prior) != analysis.checklist:
                session.refresh(analysis, ["checklist"])
                return analysis
            session.execute(
                update(Analysis)
                .where(Analysis.analysis_id == analysis_id)
                .where(Analysis.checklist.cast(Text) == prior)
                .values(checklist=checklist)
                .execution_options(synchronize_session=False)
            )
            session.commit()
            session.refresh(analysis, ["checklist"])
    return analysis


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
        return item


def update_question(
    session: Session, question_id: UUID, patch: QuestionUpdate,
) -> ClarificationQuestion | None:
    with session.begin():
        question = session.get(ClarificationQuestion, question_id)
        if question is None:
            return None
        now = datetime.now(timezone.utc).isoformat()
        if patch.user_status is not None:
            question.user_status = patch.user_status
        if patch.answer is None and patch.resolution is None:
            question.analysis.updated_at = now
            return question
        if patch.answer is not None:
            question.answer = patch.answer.strip()
        if patch.resolution is not None:
            question.resolution = patch.resolution
        if question.resolution == "resolved":
            from .vagueness import find_subjective_phrases

            answer_text = question.answer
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
        # Evidence and extraction classification remain unchanged; review is explicit.
        if question.related_item:
            item = question.related_item
            marker = "\nClarification answers:"
            base = item.description.split(marker)[0]
            resolved = [q for q in question.analysis.questions
                        if q.related_item_id == item.id and q.resolution == "resolved"]
            description = base + (marker + "\n" + "\n".join(
                f"{q.question} {q.answer}" for q in resolved) if resolved else "")
            if description != item.description:
                if item.user_status != "rejected":
                    item.user_status = "pending"
                item.edited_description = description
        from .deliverables import generate as generate_deliverables
        question.analysis.checklist = generate_deliverables(question.analysis)
        question.analysis.updated_at = now
        return question


def delete_analysis(session: Session, analysis_id: UUID) -> bool:
    statement = delete(Analysis).where(Analysis.analysis_id == analysis_id)
    with session.begin():
        # SQLite's foreign keys cascade this deletion to the three child tables.
        return session.execute(statement).rowcount == 1
