"""Application settings.

Values come from environment variables. In local development they are read
from ``backend/.env``; on Railway they are set in the service's Variables tab.
A variable that is already set in the real environment always wins over the
.env file.
"""

import os
from collections.abc import Mapping
from dataclasses import dataclass, field
from pathlib import Path

from dotenv import load_dotenv

BACKEND_DIR = Path(__file__).resolve().parent.parent
load_dotenv(BACKEND_DIR / ".env", override=False)

VALID_ENVIRONMENTS = ("development", "production")
DEFAULT_DEV_ORIGINS = ["http://localhost:5173", "http://127.0.0.1:5173"]


def _clean_url(value: str) -> str:
    return value.strip().rstrip("/")


def _split_csv(value: str) -> list[str]:
    return [_clean_url(item) for item in value.split(",") if item.strip()]


@dataclass(frozen=True)
class Settings:
    app_env: str
    supabase_url: str
    # repr=False keeps secrets out of logs and error messages.
    supabase_anon_key: str = field(repr=False)
    supabase_service_role_key: str = field(repr=False)
    gemini_api_key: str = field(repr=False)
    gemini_model: str
    frontend_url: str
    backend_url: str
    cors_origins: list[str]

    @property
    def is_production(self) -> bool:
        return self.app_env == "production"

    @property
    def supabase_auth_url(self) -> str:
        return f"{self.supabase_url}/auth/v1"

    @property
    def supabase_jwks_url(self) -> str:
        """Public keys Supabase Auth uses to sign access tokens (no secret)."""
        return f"{self.supabase_auth_url}/.well-known/jwks.json"

    @property
    def supabase_jwt_issuer(self) -> str:
        """The `iss` claim Supabase puts in this project's access tokens."""
        return self.supabase_auth_url

    def missing_required(self) -> list[str]:
        """Names (never values) of required variables that are not set."""
        required = {
            "SUPABASE_URL": self.supabase_url,
            "SUPABASE_ANON_KEY": self.supabase_anon_key,
            "SUPABASE_SERVICE_ROLE_KEY": self.supabase_service_role_key,
            "GEMINI_API_KEY": self.gemini_api_key,
            "GEMINI_MODEL": self.gemini_model,
        }
        return [name for name, value in required.items() if not value]


def load_settings(environ: Mapping[str, str] | None = None) -> Settings:
    """Build Settings from a mapping of variables (defaults to os.environ)."""
    env = os.environ if environ is None else environ

    def get(name: str) -> str:
        return (env.get(name) or "").strip()

    app_env = get("APP_ENV").lower() or "development"
    if app_env not in VALID_ENVIRONMENTS:
        raise ValueError(
            f"APP_ENV must be one of {', '.join(VALID_ENVIRONMENTS)} (got '{app_env}')"
        )

    frontend_url = _clean_url(get("FRONTEND_URL"))
    cors_origins = _split_csv(get("CORS_ORIGINS"))
    extra_origins = [frontend_url] if frontend_url else []
    if app_env == "development":
        # Vite can be opened as localhost or 127.0.0.1; allow both locally.
        extra_origins += DEFAULT_DEV_ORIGINS
    for origin in extra_origins:
        if origin not in cors_origins:
            cors_origins.append(origin)

    return Settings(
        app_env=app_env,
        supabase_url=_clean_url(get("SUPABASE_URL")),
        supabase_anon_key=get("SUPABASE_ANON_KEY"),
        supabase_service_role_key=get("SUPABASE_SERVICE_ROLE_KEY"),
        gemini_api_key=get("GEMINI_API_KEY"),
        gemini_model=get("GEMINI_MODEL"),
        frontend_url=frontend_url,
        backend_url=_clean_url(get("BACKEND_URL")),
        cors_origins=cors_origins,
    )
