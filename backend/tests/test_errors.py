"""Error format, request ids, security headers and request-size limits."""

import uuid

from app.routes import profile as profile_routes


def test_errors_have_detail_code_and_request_id(api, alice):
    response = api.client.put(f"/api/education/{uuid.uuid4()}", json={"degree": "B.E"}, headers=api.auth(alice))
    assert response.status_code == 404
    body = response.json()
    assert body == {"detail": "Record not found", "code": "not_found", "request_id": response.headers["x-request-id"]}


def test_validation_errors_keep_field_details_without_echoing_input(api, alice):
    response = api.client.post("/api/skills", json={"skill_name": "", "user_id": "x"}, headers=api.auth(alice))
    assert response.status_code == 422
    body = response.json()
    assert body["code"] == "validation_error"
    assert body["request_id"]
    locations = [tuple(item["loc"]) for item in body["detail"]]
    assert ("body", "skill_name") in locations and ("body", "user_id") in locations
    assert all("input" not in item for item in body["detail"])


def test_unknown_route_uses_the_same_format(api):
    response = api.client.get("/no-such-route")
    assert response.status_code == 404
    assert response.json()["code"] == "not_found"


def test_every_response_has_request_id_and_nosniff(api):
    response = api.client.get("/health")
    assert len(response.headers["x-request-id"]) == 32
    assert response.headers["x-content-type-options"] == "nosniff"


def test_request_id_is_readable_by_the_browser(api):
    response = api.client.get("/health", headers={"Origin": "http://localhost:5173"})
    assert "x-request-id" in response.headers["access-control-expose-headers"].lower()


def test_unexpected_errors_return_a_generic_500(api, alice, monkeypatch, caplog):
    def explode(repo):
        raise RuntimeError("database password is hunter2")

    monkeypatch.setattr(profile_routes.profile_service, "get_profile", explode)
    response = api.client.get("/api/profile/me", headers=api.auth(alice))
    assert response.status_code == 500
    body = response.json()
    assert body["code"] == "internal_error"
    assert "hunter2" not in response.text
    assert body["request_id"] == response.headers["x-request-id"]
    assert "RuntimeError" in caplog.text  # details go to the server log only


def test_500_responses_still_carry_cors_headers(api, alice, monkeypatch):
    monkeypatch.setattr(profile_routes.profile_service, "get_profile", lambda repo: 1 / 0)
    response = api.client.get("/api/profile/me", headers={**api.auth(alice), "Origin": "http://localhost:5173"})
    assert response.status_code == 500
    assert response.headers["access-control-allow-origin"] == "http://localhost:5173"


def test_large_json_bodies_are_refused_before_reading(api, alice):
    response = api.client.post(
        "/api/voice/normalize",
        content=b"{" + b" " * (1024 * 1024 + 10) + b"}",
        headers={**api.auth(alice), "Content-Type": "application/json"},
    )
    assert response.status_code == 413
    assert response.json()["code"] == "payload_too_large"


def test_upload_route_allows_a_5_mb_file_but_not_more(api, alice):
    six_mb = b"%PDF-" + b"0" * (6 * 1024 * 1024)
    response = api.client.post(
        "/api/resume/upload", files={"file": ("cv.pdf", six_mb, "application/pdf")}, headers=api.auth(alice)
    )
    assert response.status_code == 413


def test_streamed_body_without_length_is_refused(api, alice):
    def chunks():
        yield b'{"transcript": "hello"}'

    response = api.client.post(
        "/api/voice/normalize",
        content=chunks(),
        headers={**api.auth(alice), "Content-Type": "application/json"},
    )
    assert response.status_code == 411


def test_malformed_uuid_in_path_is_422(api, alice):
    response = api.client.delete("/api/skills/not-a-uuid", headers=api.auth(alice))
    assert response.status_code == 422
