"""GET/PUT /api/profile/me and /api/profile/preferences."""

import pytest


def test_get_profile_returns_the_callers_profile(api, alice, bob):
    body = api.client.get("/api/profile/me", headers=api.auth(alice)).json()
    assert body["id"] == str(alice.id)
    assert body["salary_currency"] == "INR"
    assert "user_id" not in body
    assert api.client.get("/api/profile/me", headers=api.auth(bob)).json()["id"] == str(bob.id)


def test_missing_profile_is_recreated(api, alice):
    api.store.rows("profiles").pop(str(alice.id))
    response = api.client.get("/api/profile/me", headers=api.auth(alice))
    assert response.status_code == 200
    assert response.json()["email"] == "alice@example.com"


def test_partial_update_changes_only_sent_fields(api, alice):
    headers = api.auth(alice)
    api.client.put("/api/profile/me", json={"full_name": "Alice A", "phone": "+91 98400 00000"}, headers=headers)
    response = api.client.put("/api/profile/me", json={"expected_ctc": 450000, "notice_period": 30}, headers=headers)
    body = response.json()
    assert response.status_code == 200
    assert body["full_name"] == "Alice A" and body["phone"] == "+91 98400 00000"
    assert body["expected_ctc"] == 450000 and isinstance(body["expected_ctc"], (int, float))
    assert body["notice_period"] == 30


def test_null_clears_a_field_and_blank_text_becomes_null(api, alice):
    headers = api.auth(alice)
    api.client.put("/api/profile/me", json={"location": "Chennai", "phone": "123"}, headers=headers)
    body = api.client.put("/api/profile/me", json={"location": None, "phone": "   "}, headers=headers).json()
    assert body["location"] is None and body["phone"] is None


def test_empty_update_returns_the_profile_unchanged(api, alice):
    response = api.client.put("/api/profile/me", json={}, headers=api.auth(alice))
    assert response.status_code == 200 and response.json()["id"] == str(alice.id)


def test_update_affects_only_the_caller(api, alice, bob):
    api.client.put("/api/profile/me", json={"full_name": "Alice"}, headers=api.auth(alice))
    assert api.client.get("/api/profile/me", headers=api.auth(bob)).json()["full_name"] is None


@pytest.mark.parametrize(
    "payload",
    [
        {"user_id": "00000000-0000-0000-0000-000000000000"},
        {"id": "00000000-0000-0000-0000-000000000000"},
        {"email": "not-an-email"},
        {"linkedin_url": "linkedin.com/in/alice"},
        {"github_url": "javascript:alert(1)"},
        {"current_ctc": -1},
        {"expected_ctc": 1.234},
        {"salary_currency": "RUPEES"},
        {"salary_currency": None},
        {"total_experience": 61},
        {"notice_period": 366},
        {"date_of_birth": "1899-12-31"},
        {"date_of_birth": "2999-01-01"},
        {"full_name": "x" * 201},
        {"professional_summary": "x" * 5001},
    ],
)
def test_invalid_profile_values_are_rejected(api, alice, payload):
    response = api.client.put("/api/profile/me", json=payload, headers=api.auth(alice))
    assert response.status_code == 422, payload


def test_currency_is_normalised(api, alice):
    body = api.client.put("/api/profile/me", json={"salary_currency": "usd"}, headers=api.auth(alice)).json()
    assert body["salary_currency"] == "USD"


def test_preferences_default_to_empty(api, alice):
    body = api.client.get("/api/profile/preferences", headers=api.auth(alice)).json()
    assert body == {"preferred_roles": [], "preferred_locations": [], "preferred_work_mode": [],
                    "preferred_salary": None, "preferred_employment_type": [], "updated_at": None}


def test_preferences_are_created_then_updated(api, alice, bob):
    headers = api.auth(alice)
    first = api.client.put(
        "/api/profile/preferences",
        json={"preferred_roles": ["Backend Developer", "backend developer", "SRE"], "preferred_work_mode": ["remote"]},
        headers=headers,
    )
    assert first.status_code == 200
    assert first.json()["preferred_roles"] == ["Backend Developer", "SRE"]
    second = api.client.put("/api/profile/preferences", json={"preferred_salary": 900000}, headers=headers).json()
    assert second["preferred_roles"] == ["Backend Developer", "SRE"] and second["preferred_salary"] == 900000
    assert len(api.store.rows("user_preferences")) == 1
    assert api.client.get("/api/profile/preferences", headers=api.auth(bob)).json()["preferred_roles"] == []


@pytest.mark.parametrize(
    "payload",
    [
        {"preferred_work_mode": ["moon"]},
        {"preferred_employment_type": ["gig"]},
        {"preferred_roles": None},
        {"preferred_roles": ["x"] * 21},
        {"preferred_roles": [""]},
        {"user_id": "x"},
    ],
)
def test_invalid_preferences_are_rejected(api, alice, payload):
    assert api.client.put("/api/profile/preferences", json=payload, headers=api.auth(alice)).status_code == 422
