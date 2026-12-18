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
    DeliverablesGenerateRequest,
    ExtractedItemResponse,
    ItemUpdate,
    QuestionUpdate,
    ProjectUpdate,
)
from ..schemas.assistant import (
    AssistantQuestion,
    AssistantResponse,
    AssistantStatusResponse,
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
    return Response(render_pdf(analysis, snapshot=snapshot), media_type="application/pdf",
                    headers={"Content-Disposition": f'attachment; filename="{filename}"',
                             "Access-Control-Expose-Headers": "Content-Disposition",
                             "Cache-Control": "no-store"})


@router.post("/example/export.pdf")
def export_example(payload: AnalysisResponse):
    from ..services.pdf import render_pdf
    return Response(render_pdf(payload), media_type="application/pdf")


def _check_guide_rate_limit(request: Request, session: Session) -> None:
    retry = request.app.state.guide_rate_limiter.retry_after(session.info["owner"])
    if retry:
        raise HTTPException(
            429,
            "Briefly needs a quick breather — please wait before asking another question.",
            headers={"Retry-After": str(retry)},
        )


@router.get("/assistant/status", response_model=AssistantStatusResponse)
def get_assistant_status(request: Request):
    from ..services.guide import assistant_status

    configured, provider = assistant_status(request.app.state.settings)
    return AssistantStatusResponse(configured=configured, provider=provider)


@router.post("/assistant", response_model=AssistantResponse, responses={**_EXTRACTION_ERRORS, **_RATE_LIMITED})
def ask_general_assistant(payload: AssistantQuestion, request: Request, session: SessionDep):
    from ..services.guide import respond_general

    _check_guide_rate_limit(request, session)
    saved = list(analyses.list_analyses(session, limit=25, offset=0))
    try:
        reply, provider = respond_general(
            payload.question,
            request.app.state.settings,
            analyses=saved,
            history=payload.history,
            page_context=payload.context,
        )
    except ExtractionError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from None
    return AssistantResponse(**reply.model_dump(), provider=provider)


@router.post(
    "/analyses/{analysis_id}/assistant",
    response_model=AssistantResponse,
    responses={**_NOT_FOUND, **_EXTRACTION_ERRORS, **_RATE_LIMITED},
)
def ask_assistant(analysis_id: UUID, payload: AssistantQuestion, request: Request, session: SessionDep):
    from ..services.guide import respond_for_project

    _check_guide_rate_limit(request, session)
    analysis = get_analysis(analysis_id, session)
    try:
        reply, provider = respond_for_project(
            analysis,
            payload.question,
            request.app.state.settings,
            history=payload.history,
            page_context=payload.context,
        )
    except ExtractionError as exc:
        raise HTTPException(status_code=exc.status_code, detail=str(exc)) from None
    return AssistantResponse(**reply.model_dump(), provider=provider)
