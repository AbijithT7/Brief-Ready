from fastapi import APIRouter

from ..schemas.health import HealthResponse


router = APIRouter()


@router.get("/health")
def health() -> HealthResponse:
    return HealthResponse(status="ok")
