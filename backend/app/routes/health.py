"""Liveness and readiness endpoints.

/health  - the process is up. Use this for Railway's health check.
/ready   - required configuration is present, Supabase is reachable and the
           public keys used to verify access tokens can be fetched.
           Returns 503 with the failing checks when it is not.
"""

from fastapi import APIRouter, Request, Response, status

from app import __version__
from app.database.supabase_health import check_signing_keys, check_supabase_connection
from app.schemas.health import CheckResult, HealthResponse, ReadinessResponse

router = APIRouter(tags=["Health"])


@router.get("/health", response_model=HealthResponse)
def health(request: Request) -> HealthResponse:
    settings = request.app.state.settings
    return HealthResponse(
        status="ok",
        service="applymate-backend",
        version=__version__,
        environment=settings.app_env,
    )


@router.get(
    "/ready",
    response_model=ReadinessResponse,
    responses={status.HTTP_503_SERVICE_UNAVAILABLE: {"model": ReadinessResponse}},
)
async def ready(request: Request, response: Response) -> ReadinessResponse:
    settings = request.app.state.settings
    checks: dict[str, CheckResult] = {}

    missing = settings.missing_required()
    checks["configuration"] = CheckResult(
        ok=not missing,
        detail="All required variables are set" if not missing else f"Missing: {', '.join(missing)}",
    )

    if settings.supabase_url and settings.supabase_anon_key:
        result = await check_supabase_connection(settings.supabase_url, settings.supabase_anon_key)
        checks["supabase"] = CheckResult(ok=result.ok, detail=result.detail)
    else:
        checks["supabase"] = CheckResult(
            ok=False, detail="Skipped: SUPABASE_URL and SUPABASE_ANON_KEY must be set"
        )

    if settings.supabase_url:
        keys = await check_signing_keys(settings.supabase_jwks_url)
        checks["auth_keys"] = CheckResult(ok=keys.ok, detail=keys.detail)
    else:
        checks["auth_keys"] = CheckResult(ok=False, detail="Skipped: SUPABASE_URL must be set")

    is_ready = all(check.ok for check in checks.values())
    if not is_ready:
        response.status_code = status.HTTP_503_SERVICE_UNAVAILABLE
    return ReadinessResponse(status="ready" if is_ready else "not_ready", checks=checks)
