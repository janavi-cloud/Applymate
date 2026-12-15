"""ApplyMate AI backend entry point.

Run locally (from the backend folder, with the virtual environment active):
    uvicorn app.main:app --reload --port 8000

Interactive API docs: http://localhost:8000/docs
"""

import logging
from contextlib import asynccontextmanager

from fastapi import APIRouter, Depends, FastAPI
from fastapi.middleware.cors import CORSMiddleware

from app import __version__
from app.config import Settings, load_settings
from app.database.repository import SupabaseRepository
from app.database.supabase_client import build_shared_http_client, create_user_client
from app.dependencies import get_current_user
from app.errors import register_error_handlers
from app.middleware.request_context import BodySizeLimitMiddleware, RequestContextMiddleware
from app.routes import (
    ai,
    applications,
    autofill,
    dashboard,
    education,
    experience,
    health,
    profile,
    resume,
    skills,
    voice,
)
from app.schemas.common import PRIVATE_ERROR_RESPONSES
from app.services.gemini_service import GeminiService
from app.services.resume_service import MAX_FILE_BYTES
from app.services.token_verifier import JwksCache, TokenVerifier
from app.utils.rate_limit import RateLimiter

logging.basicConfig(level=logging.INFO, format="%(levelname)s %(name)s: %(message)s")
# httpx logs every request URL at INFO (user ids, search terms); keep it quiet.
# google-genai uses the httpx2 fork, which logs the same way.
for _noisy in ("httpx", "httpcore", "httpx2", "httpcore2"):
    logging.getLogger(_noisy).setLevel(logging.WARNING)
logger = logging.getLogger("applymate")

AI_REQUESTS_PER_MINUTE = 15
PARSE_REQUESTS_PER_MINUTE = 10
UPLOAD_BODY_LIMIT = MAX_FILE_BYTES + 64 * 1024  # the file plus multipart overhead


def validate_settings(settings: Settings) -> None:
    """Fail fast in production; warn in development so setup can be finished."""
    missing = settings.missing_required()
    if not missing:
        return
    message = "Missing required environment variables: " + ", ".join(missing)
    if settings.is_production:
        raise RuntimeError(message)
    logger.warning("%s. See backend/.env.example. /ready will report not_ready.", message)


def build_api_router() -> APIRouter:
    """Every route under /api requires a verified Supabase access token."""
    api = APIRouter(
        prefix="/api",
        dependencies=[Depends(get_current_user)],
        responses=PRIVATE_ERROR_RESPONSES,
    )
    for module in (profile, education, experience, skills, resume, ai, autofill, voice, applications, dashboard):
        api.include_router(module.router)
    return api


def create_app(settings: Settings | None = None) -> FastAPI:
    settings = settings or load_settings()
    validate_settings(settings)
    http_client = build_shared_http_client()

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        yield
        app.state.http_client.close()

    app = FastAPI(
        title="ApplyMate AI API",
        version=__version__,
        description=(
            "Backend for ApplyMate AI, a voice-powered job application assistant.\n\n"
            "Every `/api` endpoint needs `Authorization: Bearer <Supabase access token>` "
            "(use the **Authorize** button). Errors return `detail`, `code` and `request_id`."
        ),
        lifespan=lifespan,
    )

    # Shared services. Tests replace these on app.state with fakes.
    app.state.settings = settings
    app.state.http_client = http_client
    app.state.token_verifier = TokenVerifier(
        JwksCache(settings.supabase_jwks_url, http_client), issuer=settings.supabase_jwt_issuer
    )
    app.state.repository_factory = lambda user: SupabaseRepository(
        create_user_client(settings, user.access_token, http_client), user
    )
    app.state.gemini = GeminiService(settings.gemini_api_key, settings.gemini_model)
    app.state.ai_rate_limiter = RateLimiter(AI_REQUESTS_PER_MINUTE, 60)
    app.state.parse_rate_limiter = RateLimiter(PARSE_REQUESTS_PER_MINUTE, 60)

    register_error_handlers(app)

    # Middleware: the last one added runs first. Order of execution:
    # CORS -> request id / logging / 500 safety net -> body size limit -> routes.
    app.add_middleware(BodySizeLimitMiddleware, path_limits={"/api/resume/upload": UPLOAD_BODY_LIMIT})
    app.add_middleware(RequestContextMiddleware)
    # Auth uses "Authorization: Bearer <token>" headers, not cookies,
    # so credentials mode is not needed.
    app.add_middleware(
        CORSMiddleware,
        allow_origins=settings.cors_origins,
        allow_credentials=False,
        allow_methods=["GET", "POST", "PUT", "DELETE", "OPTIONS"],
        allow_headers=["Authorization", "Content-Type"],
        expose_headers=["X-Request-ID"],
    )

    app.include_router(health.router)
    app.include_router(build_api_router())
    return app


app = create_app()
