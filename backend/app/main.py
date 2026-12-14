"""ApplyMate AI backend entry point.

Run locally (from the backend folder, with the virtual environment active):
    uvicorn app.main:app --reload --port 8000

Interactive API docs: http://localhost:8000/docs
"""

import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import __version__
from app.config import Settings, load_settings
from app.routes import health

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
logger = logging.getLogger("applymate")


def validate_settings(settings: Settings) -> None:
    """Fail fast in production; warn in development so setup can be finished."""
    missing = settings.missing_required()
    if not missing:
        return
    message = "Missing required environment variables: " + ", ".join(missing)
    if settings.is_production:
        raise RuntimeError(message)
    logger.warning("%s. See backend/.env.example. /ready will report not_ready.", message)


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or load_settings()
    validate_settings(settings)

    app = FastAPI(
        title="ApplyMate AI API",
        version=__version__,
        description="Backend for ApplyMate AI, a voice-powered job application assistant.",
    )
    app.state.settings = settings

    # Auth uses "Authorization: Bearer <token>" headers, not cookies,
    # so credentials mode is not needed.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
    )

    app.include_router(health.router)
    return app


app = create_app()
