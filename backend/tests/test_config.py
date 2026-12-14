import pytest

from app.config import DEFAULT_DEV_ORIGINS, load_settings
from app.main import create_app
from tests.conftest import COMPLETE_ENV


def test_complete_environment_has_nothing_missing():
    assert load_settings(COMPLETE_ENV).missing_required() == []


def test_missing_variables_are_reported_by_name():
    env = {**COMPLETE_ENV, "GEMINI_API_KEY": "", "SUPABASE_URL": "  "}
    assert load_settings(env).missing_required() == ["SUPABASE_URL", "GEMINI_API_KEY"]


def test_app_env_defaults_to_development():
    assert load_settings({}).app_env == "development"


def test_invalid_app_env_is_rejected():
    with pytest.raises(ValueError, match="APP_ENV"):
        load_settings({"APP_ENV": "staging"})


def test_production_refuses_to_start_with_missing_variables():
    env = {**COMPLETE_ENV, "APP_ENV": "production", "SUPABASE_SERVICE_ROLE_KEY": ""}
    with pytest.raises(RuntimeError, match="SUPABASE_SERVICE_ROLE_KEY"):
        create_app(load_settings(env))


def test_development_starts_with_missing_variables():
    app = create_app(load_settings({"APP_ENV": "development"}))
    assert app.state.settings.missing_required()


def test_cors_origins_are_parsed_and_include_frontend_url():
    env = {
        **COMPLETE_ENV,
        "APP_ENV": "production",
        "CORS_ORIGINS": " https://a.example.com/ , https://b.example.com,, ",
        "FRONTEND_URL": "https://app.example.com/",
    }
    assert load_settings(env).cors_origins == [
        "https://a.example.com",
        "https://b.example.com",
        "https://app.example.com",
    ]


def test_development_defaults_to_local_vite_origins():
    assert load_settings({}).cors_origins == DEFAULT_DEV_ORIGINS


def test_development_allows_both_local_hosts_alongside_frontend_url():
    env = {"FRONTEND_URL": "http://localhost:5173"}
    assert load_settings(env).cors_origins == DEFAULT_DEV_ORIGINS


def test_production_has_no_default_origins():
    assert load_settings({"APP_ENV": "production"}).cors_origins == []


def test_urls_lose_trailing_slashes():
    settings = load_settings({**COMPLETE_ENV, "SUPABASE_URL": "https://x.supabase.co/"})
    assert settings.supabase_url == "https://x.supabase.co"


def test_secrets_are_hidden_from_repr():
    text = repr(load_settings(COMPLETE_ENV))
    for secret in ("test-anon-key", "test-service-role-key", "test-gemini-key"):
        assert secret not in text
