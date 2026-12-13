from collections.abc import AsyncIterator
from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError
from fastapi.middleware.cors import CORSMiddleware

from .api import analyses, errors, health
from .config import Settings
from .database import create_database_engine
from .models import Base
from .migrations import migrate
from .middleware import RequestSizeLimitMiddleware
from .services.rate_limit import AnalysisRateLimiter


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or Settings()

    @asynccontextmanager
    async def lifespan(app: FastAPI) -> AsyncIterator[None]:
        engine = create_database_engine(settings.database_url)
        try:
            Base.metadata.create_all(engine)
            migrate(engine)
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
    app.add_exception_handler(Exception, errors.internal_error)
    app.add_middleware(RequestSizeLimitMiddleware, max_bytes=settings.max_request_bytes)
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_methods=["*"],
        allow_headers=["*"],
    )
    app.include_router(health.router, prefix="/api")
    app.include_router(analyses.router, prefix="/api")
    return app


app = create_app()
