import pytest
from fastapi.testclient import TestClient

from app.config import load_settings
from app.main import create_app

# Fake values only. Tests never read backend/.env or call real services.
COMPLETE_ENV = {
    "APP_ENV": "development",
    "SUPABASE_URL": "https://example-project.supabase.co",
    "SUPABASE_ANON_KEY": "test-anon-key",
    "SUPABASE_SERVICE_ROLE_KEY": "test-service-role-key",
    "GEMINI_API_KEY": "test-gemini-key",
    "GEMINI_MODEL": "test-model",
    "FRONTEND_URL": "http://localhost:5173",
}


@pytest.fixture
def make_client():
    """Build a TestClient for an app configured with the given variables."""

    def _make(env: dict[str, str]) -> TestClient:
        return TestClient(create_app(load_settings(env)))

    return _make
