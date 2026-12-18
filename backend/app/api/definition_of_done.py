from typing import Annotated
from uuid import UUID

from fastapi import APIRouter, HTTPException, Query, Request

from ..schemas.definition_of_done import (
    CriterionResponse, CriterionUpdate, EvidenceAttachmentRequest, GenerateCriteria, GenerationResponse,
)
from ..services import definition_of_done
from ..services.providers import ExtractionError
from ..services.rate_limit import client_identifier
from ..services.scope_history import ScopeError
from .analyses import SessionDep


router = APIRouter(prefix="/analyses/{analysis_id}/definition-of-done", tags=["Definition of Done"])


@router.get("/criteria", response_model=list[CriterionResponse])
def list_criteria(
    analysis_id: UUID, session: SessionDep, requirement_id: UUID | None = None,
    scope_version: Annotated[int | None, Query(ge=1)] = None,
    limit: Annotated[int, Query(ge=1, le=100)] = 50, offset: Annotated[int, Query(ge=0)] = 0,
):
    return definition_of_done.list_criteria(session, analysis_id, scope_version, requirement_id, limit, offset)


@router.post("/criteria/generate", response_model=GenerationResponse)
def generate_criteria(analysis_id: UUID, payload: GenerateCriteria, session: SessionDep, request: Request):
    if session.info.get("demo"):
        raise HTTPException(403, "Create a personal account to generate acceptance criteria.")

    def rate_limit():
        retry = request.app.state.analysis_rate_limiter.retry_after(client_identifier(request))
        if retry is not None:
            raise HTTPException(429, "Analysis rate limit exceeded. Please try again later.",
                                headers={"Retry-After": str(retry)})

    try:
        return definition_of_done.generate(session, analysis_id, payload, request.app.state.settings, rate_limit)
    except (ScopeError, ExtractionError) as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.get("/criteria/{criterion_id}", response_model=CriterionResponse)
def get_criterion(analysis_id: UUID, criterion_id: UUID, session: SessionDep):
    try:
        return definition_of_done.get(session, analysis_id, criterion_id)
    except ScopeError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/criteria/{criterion_id}/evidence", response_model=CriterionResponse, status_code=201)
def attach_evidence(analysis_id: UUID, criterion_id: UUID, payload: EvidenceAttachmentRequest, session: SessionDep):
    try:
        return definition_of_done.attach(session, analysis_id, criterion_id, payload)
    except ScopeError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.patch("/criteria/{criterion_id}", response_model=CriterionResponse)
def update_criterion(analysis_id: UUID, criterion_id: UUID, payload: CriterionUpdate, session: SessionDep):
    try:
        return definition_of_done.update(session, analysis_id, criterion_id, payload)
    except ScopeError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None
