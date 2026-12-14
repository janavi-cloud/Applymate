import asyncio

import httpx

from app import __version__
from app.database.supabase_health import ConnectionResult, check_supabase_connection
from app.routes import health as health_routes
from tests.conftest import COMPLETE_ENV


def test_health_returns_ok(make_client):
    response = make_client(COMPLETE_ENV).get("/health")
    assert response.status_code == 200
    assert response.json() == {
        "status": "ok",
        "service": "applymate-backend",
        "version": __version__,
        "environment": "development",
    }


def test_swagger_docs_and_openapi_are_served(make_client):
    client = make_client(COMPLETE_ENV)
    assert client.get("/docs").status_code == 200
    paths = client.get("/openapi.json").json()["paths"]
    assert "/health" in paths and "/ready" in paths


def test_ready_is_503_when_configuration_is_missing(make_client):
    response = make_client({"APP_ENV": "development"}).get("/ready")
    assert response.status_code == 503
    body = response.json()
    assert body["status"] == "not_ready"
    assert body["checks"]["configuration"]["ok"] is False
    assert "SUPABASE_URL" in body["checks"]["configuration"]["detail"]
    assert body["checks"]["supabase"]["detail"].startswith("Skipped")


def test_ready_is_200_when_config_and_supabase_are_ok(make_client, monkeypatch):
    async def fake_check(url, key):
        assert url == COMPLETE_ENV["SUPABASE_URL"]
        return ConnectionResult(True, "Connected to Supabase")

    monkeypatch.setattr(health_routes, "check_supabase_connection", fake_check)
    response = make_client(COMPLETE_ENV).get("/ready")
    assert response.status_code == 200
    assert response.json()["status"] == "ready"


def test_ready_is_503_when_supabase_fails(make_client, monkeypatch):
    async def fake_check(url, key):
        return ConnectionResult(False, "Supabase rejected SUPABASE_ANON_KEY (HTTP 401)")

    monkeypatch.setattr(health_routes, "check_supabase_connection", fake_check)
    response = make_client(COMPLETE_ENV).get("/ready")
    assert response.status_code == 503
    assert response.json()["checks"]["supabase"]["ok"] is False


def test_ready_never_exposes_secret_values(make_client, monkeypatch):
    async def fake_check(url, key):
        return ConnectionResult(False, "failed")

    monkeypatch.setattr(health_routes, "check_supabase_connection", fake_check)
    text = make_client({**COMPLETE_ENV, "GEMINI_MODEL": ""}).get("/ready").text
    for secret in ("test-anon-key", "test-service-role-key", "test-gemini-key"):
        assert secret not in text


def _run_check(handler):
    return asyncio.run(
        check_supabase_connection(
            "https://example-project.supabase.co",
            "test-anon-key",
            transport=httpx.MockTransport(handler),
        )
    )


def test_supabase_check_sends_key_to_auth_health_endpoint():
    seen = {}

    def handler(request):
        seen["url"] = str(request.url)
        seen["apikey"] = request.headers.get("apikey")
        return httpx.Response(200, json={"name": "GoTrue"})

    result = _run_check(handler)
    assert result.ok is True
    assert seen == {
        "url": "https://example-project.supabase.co/auth/v1/health",
        "apikey": "test-anon-key",
    }


def test_supabase_check_reports_rejected_key():
    result = _run_check(lambda request: httpx.Response(401))
    assert result.ok is False
    assert "HTTP 401" in result.detail


def test_supabase_check_reports_unexpected_status():
    result = _run_check(lambda request: httpx.Response(500))
    assert result.ok is False
    assert "HTTP 500" in result.detail


def test_supabase_check_reports_network_failure():
    def handler(request):
        raise httpx.ConnectError("boom", request=request)

    result = _run_check(handler)
    assert result.ok is False
    assert result.detail == "Could not reach Supabase (ConnectError)"


def test_cors_allows_frontend_origin(make_client):
    response = make_client(COMPLETE_ENV).options(
        "/health",
        headers={"Origin": "http://localhost:5173", "Access-Control-Request-Method": "GET"},
    )
    assert response.status_code == 200
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_cors_rejects_unknown_origin(make_client):
    response = make_client(COMPLETE_ENV).options(
        "/health",
        headers={"Origin": "https://evil.example.com", "Access-Control-Request-Method": "GET"},
    )
    assert "access-control-allow-origin" not in response.headers
