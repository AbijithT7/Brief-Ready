from collections.abc import Sequence
from uuid import UUID

from sqlalchemy import delete, select, update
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
    draft = extract_requirements(request.source_text, settings)
    analysis = build_analysis(request, draft)
    # The parent and all extracted records commit together.
    with session.begin():
        session.add(analysis)
    return analysis


def list_analyses(session: Session, *, limit: int = 50, offset: int = 0) -> Sequence[Analysis]:
    query = (
        _analysis_query.order_by(Analysis.project_name, Analysis.analysis_id)
        .limit(limit).offset(offset)
    )
    return session.scalars(query).all()


def get_analysis(session: Session, analysis_id: UUID) -> Analysis | None:
    return session.scalar(_analysis_query.where(Analysis.analysis_id == analysis_id))


def update_item(session: Session, item_id: UUID, patch: ItemUpdate) -> ExtractedItem | None:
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
        return session.scalar(statement)


def update_question(
    session: Session, question_id: UUID, patch: QuestionUpdate,
) -> ClarificationQuestion | None:
    statement = (
        update(ClarificationQuestion)
        .where(ClarificationQuestion.id == question_id)
        .values(user_status=patch.user_status)
        .returning(ClarificationQuestion)
    )
    with session.begin():
        return session.scalar(statement)


def delete_analysis(session: Session, analysis_id: UUID) -> bool:
    statement = delete(Analysis).where(Analysis.analysis_id == analysis_id)
    with session.begin():
        # SQLite's foreign keys cascade this deletion to the three child tables.
        return session.execute(statement).rowcount == 1
