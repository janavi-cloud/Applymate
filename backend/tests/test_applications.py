"""Job application tracker endpoints."""

import pytest

APP = {"company_name": "Acme", "job_title": "Backend Developer", "application_platform": "linkedin"}


def create(api, user, payload):
    response = api.client.post("/api/applications", json=payload, headers=api.auth(user))
    assert response.status_code == 201, response.text
    return response.json()


def test_new_application_defaults_to_saved(api, alice):
    body = create(api, alice, APP)
    assert body["application_status"] == "saved"
    assert body["application_date"] is None


def test_applied_requires_application_date(api, alice):
    response = api.client.post("/api/applications", json={**APP, "application_status": "applied"}, headers=api.auth(alice))
    assert response.status_code == 422
    ok = create(api, alice, {**APP, "application_status": "applied", "application_date": "2026-12-10"})
    assert ok["application_status"] == "applied"


def test_moving_to_applied_without_a_saved_date_is_refused(api, alice):
    saved = create(api, alice, APP)
    url = f"/api/applications/{saved['id']}"
    response = api.client.put(url, json={"application_status": "interview"}, headers=api.auth(alice))
    assert response.status_code == 422
    assert "application_date" in response.json()["detail"]
    ok = api.client.put(url, json={"application_status": "applied", "application_date": "2026-12-11"},
                        headers=api.auth(alice))
    assert ok.status_code == 200
    # Later status changes keep the saved date.
    assert api.client.put(url, json={"application_status": "interview"}, headers=api.auth(alice)).status_code == 200


def test_list_filters_search_and_paging(api, alice, bob):
    create(api, alice, {**APP, "company_name": "Acme"})
    create(api, alice, {**APP, "company_name": "Globex", "application_platform": "naukri"})
    create(api, alice, {**APP, "company_name": "Initech", "job_title": "Data Engineer",
                        "application_status": "applied", "application_date": "2026-12-01"})
    create(api, bob, {**APP, "company_name": "Bob Corp"})
    headers = api.auth(alice)

    everything = api.client.get("/api/applications", headers=headers).json()
    assert everything["total"] == 3 and len(everything["items"]) == 3
    assert everything["items"][0]["company_name"] == "Initech"  # newest first

    assert api.client.get("/api/applications?status=applied", headers=headers).json()["total"] == 1
    assert api.client.get("/api/applications?platform=naukri", headers=headers).json()["total"] == 1
    assert api.client.get("/api/applications?search=data", headers=headers).json()["total"] == 1
    page = api.client.get("/api/applications?limit=2&offset=2", headers=headers).json()
    assert page["total"] == 3 and len(page["items"]) == 1 and page["limit"] == 2 and page["offset"] == 2


@pytest.mark.parametrize("query", ["status=done", "platform=myspace", "limit=0", "limit=101", "offset=-1"])
def test_invalid_list_parameters(api, alice, query):
    assert api.client.get(f"/api/applications?{query}", headers=api.auth(alice)).status_code == 422


@pytest.mark.parametrize(
    "payload",
    [
        {"company_name": "", "job_title": "x"},
        {**APP, "job_url": "ftp://example.com"},
        {**APP, "application_status": "ghosted"},
        {**APP, "application_platform": "myspace"},
        {**APP, "notes": "x" * 10001},
        {**APP, "user_id": "00000000-0000-0000-0000-000000000000"},
    ],
)
def test_invalid_applications_are_rejected(api, alice, payload):
    assert api.client.post("/api/applications", json=payload, headers=api.auth(alice)).status_code == 422


def test_other_users_cannot_touch_applications(api, alice, bob):
    created = create(api, alice, APP)
    url = f"/api/applications/{created['id']}"
    assert api.client.get("/api/applications", headers=api.auth(bob)).json()["total"] == 0
    assert api.client.put(url, json={"notes": "mine now"}, headers=api.auth(bob)).status_code == 404
    assert api.client.delete(url, headers=api.auth(bob)).status_code == 404
    assert api.client.get("/api/applications", headers=api.auth(alice)).json()["items"][0]["notes"] is None


def test_delete_application(api, alice):
    created = create(api, alice, APP)
    assert api.client.delete(f"/api/applications/{created['id']}", headers=api.auth(alice)).status_code == 204
    assert api.client.get("/api/applications", headers=api.auth(alice)).json()["total"] == 0
