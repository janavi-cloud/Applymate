"""The published API contract: endpoints, security and documented responses."""

import pytest

from tests.conftest import COMPLETE_ENV

# The 27 endpoints the master plan requires for Phase 3.
REQUIRED = {
    ("GET", "/health"), ("GET", "/ready"),
    ("GET", "/api/profile/me"), ("PUT", "/api/profile/me"),
    ("GET", "/api/education"), ("POST", "/api/education"),
    ("PUT", "/api/education/{record_id}"), ("DELETE", "/api/education/{record_id}"),
    ("GET", "/api/experience"), ("POST", "/api/experience"),
    ("PUT", "/api/experience/{record_id}"), ("DELETE", "/api/experience/{record_id}"),
    ("GET", "/api/skills"), ("POST", "/api/skills"), ("DELETE", "/api/skills/{record_id}"),
    ("POST", "/api/resume/upload"), ("GET", "/api/resume"), ("POST", "/api/resume/parse"),
    ("POST", "/api/ai/generate-answer"), ("POST", "/api/ai/analyze-question"),
    ("POST", "/api/autofill/detect"), ("POST", "/api/autofill/map-fields"),
    ("GET", "/api/applications"), ("POST", "/api/applications"),
    ("PUT", "/api/applications/{record_id}"), ("DELETE", "/api/applications/{record_id}"),
    ("GET", "/api/dashboard/stats"),
}
# The additions approved with the Phase 3 plan.
APPROVED_EXTRAS = {
    ("GET", "/api/profile/preferences"), ("PUT", "/api/profile/preferences"),
    ("PUT", "/api/skills/{record_id}"), ("DELETE", "/api/resume/{resume_id}"),
    ("POST", "/api/voice/normalize"),
}


@pytest.fixture(scope="module")
def spec():
    from fastapi.testclient import TestClient

    from app.config import load_settings
    from app.main import create_app

    return TestClient(create_app(load_settings(COMPLETE_ENV))).get("/openapi.json").json()


def operations(spec):
    for path, items in spec["paths"].items():
        for method, operation in items.items():
            yield method.upper(), path, operation


def test_exactly_the_planned_endpoints_exist(spec):
    assert len(REQUIRED) == 27 and len(APPROVED_EXTRAS) == 5
    published = {(method, path) for method, path, _ in operations(spec)}
    assert published == REQUIRED | APPROVED_EXTRAS


def test_every_private_endpoint_requires_the_bearer_token(spec):
    assert spec["components"]["securitySchemes"]["SupabaseAccessToken"] == {
        "type": "http", "scheme": "bearer",
        "description": "The signed-in user's Supabase access token (from supabase.auth.getSession()).",
    }
    for method, path, operation in operations(spec):
        if path.startswith("/api/"):
            assert operation.get("security") == [{"SupabaseAccessToken": []}], (method, path)
            for code in ("401", "403", "422", "503"):
                assert code in operation["responses"], (method, path, code)
        else:
            assert "security" not in operation, (method, path)


def test_every_endpoint_is_documented(spec):
    for method, path, operation in operations(spec):
        assert operation.get("summary") and operation.get("tags"), (method, path)
        success = [code for code in operation["responses"] if code.startswith("2")]
        assert len(success) == 1, (method, path)
        if method == "DELETE":
            assert success == ["204"], path
        elif method == "POST" and path in {"/api/education", "/api/experience", "/api/skills",
                                           "/api/applications", "/api/resume/upload"}:
            assert success == ["201"], path
        if success != ["204"]:
            assert "schema" in operation["responses"][success[0]]["content"]["application/json"], (method, path)


def test_errors_share_one_shape(spec):
    error = spec["components"]["schemas"]["ErrorResponse"]
    assert set(error["properties"]) == {"detail", "code", "request_id"}
    for method, path, operation in operations(spec):
        for code, response in operation["responses"].items():
            if code.startswith(("4", "5")) and path.startswith("/api/"):
                ref = response["content"]["application/json"]["schema"]["$ref"]
                assert ref.endswith("/ErrorResponse"), (method, path, code)


@pytest.mark.parametrize(
    "path, codes",
    [
        ("/api/ai/generate-answer", {"429", "502", "503", "504"}),
        ("/api/ai/analyze-question", {"429", "502", "503", "504"}),
        ("/api/resume/upload", {"409", "413", "415"}),
        ("/api/resume/parse", {"404", "429"}),
        ("/api/skills", {"409"}),
    ],
)
def test_specific_errors_are_documented(spec, path, codes):
    method = "post"
    assert codes <= set(spec["paths"][path][method]["responses"])


def test_request_bodies_reject_unknown_fields(spec):
    schemas = spec["components"]["schemas"]
    for name in ("ProfileUpdate", "PreferencesUpdate", "EducationCreate", "ExperienceCreate", "SkillCreate",
                 "ApplicationCreate", "ApplicationUpdate", "GenerateAnswerRequest", "DetectRequest",
                 "VoiceNormalizeRequest"):
        assert schemas[name].get("additionalProperties") is False, name


def test_resume_upload_is_multipart(spec):
    body = spec["paths"]["/api/resume/upload"]["post"]["requestBody"]["content"]
    assert list(body) == ["multipart/form-data"]


def test_swagger_and_redoc_pages_are_served(make_client):
    client = make_client(COMPLETE_ENV)
    for page in ("/docs", "/redoc"):
        response = client.get(page)
        assert response.status_code == 200 and "text/html" in response.headers["content-type"], page
    assert client.get("/openapi.json").json()["info"]["title"] == "ApplyMate AI API"
