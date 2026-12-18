from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, Request

from ..schemas.scope_history import (
    ScopeMessage, ScopeReview, ScopeSubmissionResponse, ScopeSubmissionSummary,
    ScopeVersionResponse, ScopeVersionSummary,
)
from ..services import scope_history as scope
from ..services.providers import ExtractionError, validate_conversation
from ..services.rate_limit import client_identifier
from .analyses import SessionDep


router = APIRouter(prefix="/analyses/{analysis_id}/scope", tags=["Scope Time Machine"])
PageSize = Annotated[int, Query(ge=1, le=100)]
Offset = Annotated[int, Query(ge=0)]


@router.post("/versions", response_model=ScopeVersionResponse, status_code=201)
def publish_baseline(analysis_id: UUID, session: SessionDep):
    """Publish the accepted requirements in the saved brief as version 1."""
    try:
        return scope.publish_baseline(session, analysis_id)
    except scope.ScopeError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.get("/versions", response_model=list[ScopeVersionSummary])
def list_versions(analysis_id: UUID, session: SessionDep, limit: PageSize = 50, offset: Offset = 0):
    return session.scalars(scope.versions(analysis_id).limit(limit).offset(offset)).all()


@router.get("/versions/latest", response_model=ScopeVersionResponse)
def get_latest(analysis_id: UUID, session: SessionDep):
    snapshot = scope.latest(session, analysis_id)
    if snapshot is None:
        raise HTTPException(404, "Approved scope not found.")
    return snapshot


@router.get("/versions/{version}", response_model=ScopeVersionResponse)
def get_version(analysis_id: UUID, version: int, session: SessionDep):
    snapshot = session.get(scope.ScopeVersion, (analysis_id, version))
    if snapshot is None:
        raise HTTPException(404, "Scope version not found.")
    return snapshot


@router.post("/submissions", response_model=ScopeSubmissionResponse, status_code=201)
def submit(analysis_id: UUID, payload: ScopeMessage, session: SessionDep, request: Request):
    if session.info.get("demo"):
        raise HTTPException(403, "Create a personal account to analyse new messages.")
    settings = request.app.state.settings

    def rate_limit():
        retry = request.app.state.analysis_rate_limiter.retry_after(client_identifier(request))
        if retry is not None:
            raise HTTPException(429, "Analysis rate limit exceeded. Please try again later.",
                                headers={"Retry-After": str(retry)})

    try:
        validate_conversation(payload.source_text, settings)
        return scope.submit(session, analysis_id, payload.source_text, settings, rate_limit)
    except (scope.ScopeError, ExtractionError) as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.get("/submissions", response_model=list[ScopeSubmissionSummary])
def list_submissions(analysis_id: UUID, session: SessionDep, limit: PageSize = 50, offset: Offset = 0):
    query = scope.submissions(analysis_id).order_by(
        scope.ScopeSubmission.submitted_at.desc(), scope.ScopeSubmission.id,
    )
    return session.scalars(query.limit(limit).offset(offset)).all()


@router.get("/submissions/{submission_id}", response_model=ScopeSubmissionResponse)
def get_submission(analysis_id: UUID, submission_id: UUID, session: SessionDep):
    try:
        return scope.get_submission(session, analysis_id, submission_id)
    except scope.ScopeError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.patch("/submissions/{submission_id}/changes/{change_id}", response_model=ScopeSubmissionResponse)
def review(analysis_id: UUID, submission_id: UUID, change_id: UUID, payload: ScopeReview, session: SessionDep):
    try:
        return scope.review(session, analysis_id, submission_id, change_id, payload.decision, payload.expected_version)
    except scope.ScopeError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None
