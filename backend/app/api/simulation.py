from uuid import UUID

from fastapi import APIRouter, HTTPException, Request

from ..schemas.simulation import SimulationCandidate, SimulationResponse, SimulationUpdate
from ..services import simulation
from ..services.providers import ExtractionError
from ..services.rate_limit import client_identifier
from ..services.scope_history import ScopeError
from .analyses import SessionDep


router = APIRouter(prefix="/analyses/{analysis_id}/simulations", tags=["Misunderstanding Simulator"])


@router.get("", response_model=list[SimulationCandidate])
def candidates(analysis_id: UUID, session: SessionDep):
    try:
        return simulation.candidates(session, analysis_id)
    except ScopeError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.get("/{question_id}", response_model=SimulationResponse)
def get(analysis_id: UUID, question_id: UUID, session: SessionDep):
    try:
        return simulation.get(session, analysis_id, question_id)
    except ScopeError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.post("/{question_id}/generate", response_model=SimulationResponse)
def generate(analysis_id: UUID, question_id: UUID, session: SessionDep, request: Request):
    if session.info.get("demo"):
        raise HTTPException(403, "Create a personal account to generate interpretations.")

    def rate_limit():
        retry = request.app.state.analysis_rate_limiter.retry_after(client_identifier(request))
        if retry is not None:
            raise HTTPException(429, "Analysis rate limit exceeded. Please try again later.",
                                headers={"Retry-After": str(retry)})

    try:
        return simulation.generate(session, analysis_id, question_id, request.app.state.settings, rate_limit)
    except (ScopeError, ExtractionError) as exc:
        raise HTTPException(exc.status_code, str(exc)) from None


@router.patch("/{question_id}", response_model=SimulationResponse)
def update(analysis_id: UUID, question_id: UUID, payload: SimulationUpdate, session: SessionDep):
    try:
        return simulation.update(session, analysis_id, question_id, payload)
    except ScopeError as exc:
        raise HTTPException(exc.status_code, str(exc)) from None
