from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import Depends, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware

from .api import auth
from .api import analyses, definition_of_done, errors, health, scope_history, simulation
from .config import Settings
from .database import create_database_engine
from .migrations import migrate
from .middleware import RequestSizeLimitMiddleware
from .services.rate_limit import AnalysisRateLimiter


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        engine = create_database_engine(settings.database_url)
        try:
            migrate(engine, initialize=True)
            app.state.engine = engine
            yield
        finally:
            engine.dispose()

    app = FastAPI(title="BriefReady", lifespan=lifespan)
    app.state.settings = settings
    app.state.analysis_rate_limiter = AnalysisRateLimiter(
        settings.analysis_rate_limit, settings.analysis_rate_window_seconds
    )
    app.add_exception_handler(RequestValidationError, errors.validation_error)
    app.add_middleware(RequestSizeLimitMiddleware, max_bytes=settings.max_request_bytes)

    @app.middleware("http")
    async def private_responses(request: Request, call_next):
        try:
            response = await call_next(request)
        except Exception as exc:
            # Handle endpoint errors before CORS and avoid re-logging raw SQL/provider errors in ASGI.
            response = await errors.internal_error(request, exc)
        if request.headers.get("authorization") or request.url.path.startswith("/api/auth/"):
            response.headers["Cache-Control"] = "no-store"
        response.headers.setdefault("X-Content-Type-Options", "nosniff")
        response.headers.setdefault("X-Frame-Options", "DENY")
        response.headers.setdefault("Referrer-Policy", "no-referrer")
        response.headers.setdefault("Permissions-Policy", "camera=(), microphone=(), geolocation=(), payment=()")
        return response

    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.include_router(health.router, prefix="/api")
    app.state.guide_rate_limiter = AnalysisRateLimiter(20, 60)
    app.state.attachment_rate_limiter = AnalysisRateLimiter(20, 60)
    app.state.auth_limiter = AnalysisRateLimiter(30, 60)
    app.include_router(auth.router, prefix="/api/auth")
    app.include_router(analyses.router, prefix="/api", dependencies=[Depends(auth.authorize)])
    app.include_router(scope_history.router, prefix="/api", dependencies=[Depends(auth.authorize)])
    app.include_router(simulation.router, prefix="/api", dependencies=[Depends(auth.authorize)])
    app.include_router(definition_of_done.router, prefix="/api", dependencies=[Depends(auth.authorize)])
    return app


app = create_app()
