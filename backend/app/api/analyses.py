from collections.abc import Sequence
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Depends, HTTPException, Query, Request, Response
from sqlalchemy.orm import Session

from ..database import get_session
from ..models import Analysis, ClarificationQuestion, ExtractedItem
from ..schemas.analysis import (
    AnalysisDetail,
    AnalysisRequest,
    AnalysisResponse,
    ClarificationQuestionResponse,
    ExtractedItemResponse,
    ItemUpdate,
    QuestionUpdate,
    ProjectUpdate,
)
from ..services import analyses
from ..services.markdown import render_markdown
from ..services.providers import ExtractionError, validate_conversation
from ..services.rate_limit import client_identifier
from .errors import ErrorResponse


router = APIRouter(responses={422: {"model": ErrorResponse}, 500: {"model": ErrorResponse}})
_NOT_FOUND = {404: {"model": ErrorResponse}}
_EXTRACTION_ERRORS = {code: {"model": ErrorResponse} for code in (502, 503, 504)}
_RATE_LIMITED = {429: {"model": ErrorResponse}}
SessionDep = Annotated[Session, Depends(get_session)]


# The API contract advertises /analyse. The collection POST is an alias.
@router.post(
    "/analyse",
    response_model=AnalysisResponse,
    status_code=201,
    responses={**_EXTRACTION_ERRORS, **_RATE_LIMITED},
)
@router.post(
    "/analyses",
    response_model=AnalysisResponse,
    status_code=201,
    include_in_schema=False,
    responses={**_EXTRACTION_ERRORS, **_RATE_LIMITED},
)
def create_analysis(payload: AnalysisRequest, request: Request, session: SessionDep) -> Analysis:
    """Extract project requirements and verify their evidence before saving."""
    try:
        validate_conversation(payload.source_text, request.app.state.settings)
    except ExtractionError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from None

    client_id = client_identifier(request)
    retry_after = request.app.state.analysis_rate_limiter.retry_after(client_id)
    if retry_after is not None:
        raise HTTPException(
            status_code=429,
            detail="Analysis rate limit exceeded. Please try again later.",
            headers={"Retry-After": str(retry_after)},
        )
    try:
        return analyses.create_analysis(session, payload, request.app.state.settings)
    except ExtractionError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from None


@router.get("/analyses", response_model=list[AnalysisResponse])
def list_analyses(
    session: SessionDep,
    limit: Annotated[int, Query(ge=1, le=100)] = 50,
    offset: Annotated[int, Query(ge=0, le=100_000)] = 0,
) -> Sequence[Analysis]:
    return analyses.list_analyses(session, limit=limit, offset=offset)


@router.get("/analyses/{analysis_id}", response_model=AnalysisDetail, responses=_NOT_FOUND)
def get_analysis(analysis_id: UUID, session: SessionDep) -> Analysis:
    analysis = analyses.get_analysis(session, analysis_id)
    if analysis is None:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    return analysis


@router.get(
    "/analyses/{analysis_id}/export",
    response_class=Response,
    responses={**_NOT_FOUND, 200: {"content": {"text/markdown": {"schema": {"type": "string"}}}}},
)
def export_analysis(analysis_id: UUID, session: SessionDep) -> Response:
    analysis = analyses.get_analysis(session, analysis_id)
    if analysis is None:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    markdown = render_markdown(AnalysisResponse.model_validate(analysis))
    return Response(content=markdown, media_type="text/markdown")


@router.patch("/items/{item_id}", response_model=ExtractedItemResponse, responses=_NOT_FOUND)
def update_item(item_id: UUID, patch: ItemUpdate, session: SessionDep) -> ExtractedItem:
    item = analyses.update_item(session, item_id, patch)
    if item is None:
        raise HTTPException(status_code=404, detail="Item not found.")
    return item


@router.patch(
    "/questions/{question_id}", response_model=ClarificationQuestionResponse, responses=_NOT_FOUND
)
def update_question(
    question_id: UUID, patch: QuestionUpdate, session: SessionDep,
) -> ClarificationQuestion:
    question = analyses.update_question(session, question_id, patch)
    if question is None:
        raise HTTPException(status_code=404, detail="Question not found.")
    return question


@router.delete("/analyses/{analysis_id}", response_class=Response, responses=_NOT_FOUND)
def delete_analysis(analysis_id: UUID, session: SessionDep) -> Response:
    if not analyses.delete_analysis(session, analysis_id):
        raise HTTPException(status_code=404, detail="Analysis not found.")
    return Response(status_code=200)


@router.patch("/analyses/{analysis_id}", response_model=AnalysisDetail)
def update_project(analysis_id: UUID, patch: ProjectUpdate, session: SessionDep):
    from datetime import datetime, timezone
    analysis = get_analysis(analysis_id, session)
    if patch.project_name is not None:
        analysis.project_name = patch.project_name.strip()
    if patch.checklist is not None:
        valid = {str(item.id) for item in analysis.items}
        if any(str(ref) not in valid for row in patch.checklist for ref in row.requirement_ids):
            raise HTTPException(422, "Checklist references an unknown requirement.")
        previous = {row['id']: row for row in analysis.checklist or []}
        rows = [row.model_dump(mode="json") for row in patch.checklist]
        for row in rows:
            prior = previous.get(row['id'])
            if prior and not row.get('manual'):
                row['edited'] = bool(row.get('edited') or prior.get('edited') or
                                     row['description'] != prior['description'] or
                                     row['category'] != prior.get('category', 'General'))
        analysis.checklist = rows
    analysis.updated_at = datetime.now(timezone.utc).isoformat()
    session.commit()
    return analysis


@router.post("/analyses/{analysis_id}/deliverables", response_model=AnalysisDetail)
def generate_deliverables(analysis_id: UUID, session: SessionDep):
    from ..services.deliverables import generate
    from datetime import datetime, timezone
    analysis = get_analysis(analysis_id, session)
    analysis.checklist = generate(analysis)
    analysis.updated_at = datetime.now(timezone.utc).isoformat()
    session.commit()
    return analysis


def _pdf_filename(project_name: str) -> str:
    import re
    from unicodedata import normalize

    stem = re.sub(r"[^\w]+", "-", normalize("NFKD", project_name).encode("ascii", "ignore").decode("ascii").lower()).strip("-")
    return f"{stem or 'briefready'}.pdf"


@router.get("/analyses/{analysis_id}/export.pdf")
def export_pdf(analysis_id: UUID, session: SessionDep):
    from ..services.pdf import render_pdf
    analysis = get_analysis(analysis_id, session)
    filename = _pdf_filename(analysis.project_name)
    return Response(render_pdf(analysis), media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{filename}"',
                             "Access-Control-Expose-Headers": "Content-Disposition",
                             "Cache-Control": "no-store"})


@router.post("/example/export.pdf")
def export_example(payload: AnalysisResponse):
    from ..services.pdf import render_pdf
    return Response(render_pdf(payload), media_type="application/pdf")
