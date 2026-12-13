from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import text
from sqlalchemy.exc import SQLAlchemyError
from sqlalchemy.orm import Session

from ..database import get_session
from ..schemas.health import HealthResponse
from .errors import ErrorResponse


router = APIRouter()


@router.get("/health")
def health() -> HealthResponse:
    return HealthResponse(status="ok")


@router.get("/ready", responses={503: {"model": ErrorResponse}})
def readiness(session: Annotated[Session, Depends(get_session)]) -> HealthResponse:
    """Check database connectivity without calling a paid extraction provider."""
    try:
        session.execute(text("SELECT 1"))
    except SQLAlchemyError:
        raise HTTPException(status_code=503, detail="Database is unavailable.") from None
    return HealthResponse(status="ok")
