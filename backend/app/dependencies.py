"""FastAPI dependencies shared by the routes.

`get_current_user` runs on every `/api` request (it is attached to the `/api`
router in `app/main.py`, so no route can forget it). The other dependencies
reuse its result; FastAPI runs it only once per request.

The objects behind these dependencies (token verifier, repository factory,
Gemini service, rate limiters) are created in `create_app()` and stored on
`app.state`, which lets tests replace them with fakes.
"""

import logging

from fastapi import Depends, Request
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer

from app.config import Settings
from app.errors import AuthenticationError, PermissionDeniedError, ServiceUnavailableError
from app.services.token_verifier import (
    AnonymousUserError,
    CurrentUser,
    InvalidTokenError,
    SigningKeysUnavailableError,
)

logger = logging.getLogger("applymate.auth")

bearer_scheme = HTTPBearer(
    auto_error=False,
    scheme_name="SupabaseAccessToken",
    description="The signed-in user's Supabase access token (from supabase.auth.getSession()).",
)


def get_settings(request: Request) -> Settings:
    return request.app.state.settings


def get_current_user(
    request: Request,
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
) -> CurrentUser:
    if credentials is None:
        raise AuthenticationError("Missing bearer token")
    try:
        user = request.app.state.token_verifier.verify(credentials.credentials)
    except InvalidTokenError as exc:
        logger.info("Rejected access token: %s", exc.reason)
        raise AuthenticationError() from None
    except AnonymousUserError:
        raise PermissionDeniedError("Sign in with a registered ApplyMate account") from None
    except SigningKeysUnavailableError:
        logger.warning("Could not fetch Supabase signing keys")
        raise ServiceUnavailableError(
            "Sign-in could not be checked right now. Please try again shortly."
        ) from None
    request.state.user_id = str(user.id)
    return user


def get_repository(request: Request, user: CurrentUser = Depends(get_current_user)):
    """Data access for the verified caller only (see app/database/repository.py)."""
    return request.app.state.repository_factory(user)


def get_gemini(request: Request):
    return request.app.state.gemini


def ai_rate_limit(request: Request, user: CurrentUser = Depends(get_current_user)) -> None:
    request.app.state.ai_rate_limiter.check(str(user.id), "AI requests")


def parse_rate_limit(request: Request, user: CurrentUser = Depends(get_current_user)) -> None:
    request.app.state.parse_rate_limiter.check(str(user.id), "resume parsing requests")
