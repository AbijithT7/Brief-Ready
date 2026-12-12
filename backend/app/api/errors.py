import logging
import traceback

from fastapi import Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from pydantic import BaseModel


logger = logging.getLogger(__name__)


class ErrorResponse(BaseModel):
    detail: str


async def validation_error(_request: Request, exc: RequestValidationError) -> JSONResponse:
    error = exc.errors()[0]
    field = ".".join(str(part) for part in error["loc"])
    return JSONResponse(status_code=422, content={"detail": f"{field}: {error['msg']}"})


async def internal_error(request: Request, exc: Exception) -> JSONResponse:
    # Exception messages (especially SQLAlchemy errors) can contain source text,
    # bound SQL parameters or provider credentials. Log frames, never values.
    route = request.scope.get("route")
    logger.error(
        "Unhandled %s on %s %s\n%s",
        type(exc).__name__, request.method, getattr(route, "path", "<unmatched>"),
        "\n".join(
            f"{frame.filename}:{frame.lineno} in {frame.name}"
            for frame in traceback.extract_tb(exc.__traceback__)
        ),
    )
    return JSONResponse(status_code=500, content={"detail": "Internal server error."})
