from collections.abc import Sequence
from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, Body, Depends, HTTPException, Query, Request, Response
from sqlalchemy.orm import Session
from pydantic import BaseModel, Field

from ..database import get_session
from ..models import Analysis, ClarificationQuestion, ExtractedItem
from ..schemas.analysis import (
    AnalysisDetail,
    AnalysisRequest,
    AnalysisResponse,
    ClarificationQuestionResponse,
    DeliverablesGenerateRequest,
    ExtractedItemResponse,
    ItemUpdate,
    QuestionUpdate,
    ProjectUpdate,
)
from ..services import analyses, definition_of_done, scope_history
from ..services.attachments import AttachmentError, extract_attachment
from ..services.markdown import render_markdown
from ..services.providers import ExtractionError, validate_conversation
from ..services.rate_limit import client_identifier
from .errors import ErrorResponse


router = APIRouter(responses={422: {"model": ErrorResponse}, 500: {"model": ErrorResponse}})
_NOT_FOUND = {404: {"model": ErrorResponse}}
_EXTRACTION_ERRORS = {code: {"model": ErrorResponse} for code in (502, 503, 504)}
_RATE_LIMITED = {429: {"model": ErrorResponse}}
SessionDep = Annotated[Session, Depends(get_session)]


@router.post("/attachments/extract")
def read_attachment(
    request: Request, response: Response, session: SessionDep,
    filename: Annotated[str, Query(min_length=1, max_length=255)],
    content: Annotated[bytes, Body(media_type="application/octet-stream")] = b"",
):
    if session.info.get("demo"):
        raise HTTPException(403, "Sign in with a personal account to extract an attachment.")
    retry = request.app.state.attachment_rate_limiter.retry_after(session.info["owner"])
    if retry:
        raise HTTPException(429, "Please wait before extracting another attachment.", headers={"Retry-After": str(retry)})
    try:
        text = extract_attachment(filename, content, request.app.state.settings.max_conversation_length)
    except AttachmentError as exc:
        raise HTTPException(422, str(exc)) from None
    response.headers["Cache-Control"] = "no-store"
    return {"text": text}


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
    if session.info.get("demo"):
        raise HTTPException(403, "Explore the samples or create a personal account to analyse new messages.")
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
    from ..services.definition_of_done import list_criteria
    from ..services.scope_history import latest

    analysis = analyses.get_analysis(session, analysis_id)
    if analysis is None:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    snapshot = latest(session, analysis_id)
    criteria = list_criteria(session, analysis_id, None, None, 200, 0)
    markdown = render_markdown(
        AnalysisResponse.model_validate(analysis),
        snapshot=snapshot,
        criteria=criteria,
    )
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
    try:
        question = analyses.update_question(session, question_id, patch)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None
    if question is None:
        raise HTTPException(status_code=404, detail="Question not found.")
    return question


@router.delete("/analyses/{analysis_id}", response_class=Response, responses=_NOT_FOUND)
def delete_analysis(analysis_id: UUID, session: SessionDep) -> Response:
    if not analyses.delete_analysis(session, analysis_id):
        raise HTTPException(status_code=404, detail="Analysis not found.")
    return Response(status_code=200)


@router.patch("/analyses/{analysis_id}", response_model=AnalysisDetail, responses=_NOT_FOUND)
def update_project(analysis_id: UUID, patch: ProjectUpdate, session: SessionDep):
    try:
        analysis = analyses.update_project(session, analysis_id, patch)
    except ValueError as exc:
        raise HTTPException(status_code=422, detail=str(exc)) from None
    if analysis is None:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    return analysis


@router.post("/analyses/{analysis_id}/deliverables", response_model=AnalysisDetail, responses=_NOT_FOUND)
def generate_deliverables(
    analysis_id: UUID,
    session: SessionDep,
    payload: DeliverablesGenerateRequest | None = None,
    reset_dismissed: bool = False,
):
    should_reset = bool(reset_dismissed or (payload and payload.reset_dismissed))
    analysis = analyses.regenerate_deliverables(session, analysis_id, reset_dismissed=should_reset)
    if analysis is None:
        raise HTTPException(status_code=404, detail="Analysis not found.")
    return analysis


def _pdf_filename(project_name: str) -> str:
    import re
    from unicodedata import normalize

    stem = re.sub(r"[^\w]+", "-", normalize("NFKD", project_name).encode("ascii", "ignore").decode("ascii").lower()).strip("-")
    return f"{stem or 'briefready'}.pdf"


@router.get("/analyses/{analysis_id}/export.pdf")
def export_pdf(analysis_id: UUID, session: SessionDep, scope_version: Annotated[int | None, Query(ge=1)] = None):
    from ..models import ScopeVersion
    from ..services.pdf import render_pdf
    from ..services.scope_history import latest

    analysis = get_analysis(analysis_id, session)
    snapshot = (latest(session, analysis_id) if scope_version is None
                else session.get(ScopeVersion, (analysis_id, scope_version)))
    if scope_version is not None and snapshot is None:
        raise HTTPException(404, "Scope version not found.")
    filename = _pdf_filename(analysis.project_name)
    if snapshot is not None:
        filename = filename.removesuffix(".pdf") + f"-scope-v{snapshot.version}.pdf"
    criteria, awaiting_revision = definition_of_done.verification_snapshot(session, snapshot) if snapshot else ([], [])
    return Response(render_pdf(analysis, snapshot=snapshot, criteria=criteria, awaiting_revision=awaiting_revision),
                    media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{filename}"',
                             "Access-Control-Expose-Headers": "Content-Disposition",
                             "Cache-Control": "no-store"})


@router.post("/example/export.pdf")
def export_example(payload: AnalysisResponse):
    from ..services.pdf import render_pdf
    return Response(render_pdf(payload), media_type="application/pdf")


class AssistantQuestion(BaseModel):
    question: str = Field(min_length=1, max_length=400)


@router.post("/analyses/{analysis_id}/assistant")
def ask_assistant(analysis_id: UUID, payload: AssistantQuestion, request: Request, session: SessionDep):
    from ..services.guide import answer
    retry = request.app.state.guide_rate_limiter.retry_after(session.info["owner"])
    if retry:
        raise HTTPException(429, "Please wait before asking another question.", headers={"Retry-After": str(retry)})
    analysis = get_analysis(analysis_id, session)
    snapshot = scope_history.latest(session, analysis_id)
    criteria, awaiting_revision = definition_of_done.verification_snapshot(session, snapshot) if snapshot else ([], [])
    proposals = session.scalars(scope_history.submissions(analysis_id)
                                .order_by(scope_history.ScopeSubmission.submitted_at.desc()).limit(5)).all()
    return {"answer": answer(
        analysis, payload.question, request.app.state.settings,
        snapshot=snapshot, criteria=criteria, awaiting_revision=awaiting_revision, proposals=proposals,
    )}
