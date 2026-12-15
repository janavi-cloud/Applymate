"""Education, experience and skills: CRUD, validation and per-user isolation."""

import uuid

import pytest

EDUCATION = {"degree": "B.E", "institution": "Anna University", "specialization": "CSE", "graduation_year": 2022, "cgpa": 8.4}
EXPERIENCE = {"company_name": "Acme", "designation": "Developer", "start_date": "2022-07-01", "employment_type": "full_time"}


def create(api, user, path, payload):
    response = api.client.post(path, json=payload, headers=api.auth(user))
    assert response.status_code == 201, response.text
    return response.json()


@pytest.mark.parametrize(
    "path, payload, change",
    [
        ("/api/education", EDUCATION, {"cgpa": 8.9}),
        ("/api/experience", EXPERIENCE, {"designation": "Senior Developer"}),
        ("/api/skills", {"skill_name": "Python", "proficiency_level": "advanced"}, {"category": "Languages"}),
    ],
)
def test_crud_round_trip(api, alice, path, payload, change):
    created = create(api, alice, path, payload)
    assert "user_id" not in created
    stored = api.store.rows(path.rsplit("/", 1)[1])[created["id"]]
    assert stored["user_id"] == str(alice.id)

    listed = api.client.get(path, headers=api.auth(alice)).json()
    assert [item["id"] for item in listed] == [created["id"]]

    updated = api.client.put(f"{path}/{created['id']}", json=change, headers=api.auth(alice))
    assert updated.status_code == 200
    for key, value in change.items():
        assert updated.json()[key] == value
    for key, value in payload.items():
        if key not in change:
            assert updated.json()[key] == value  # partial update keeps other fields

    assert api.client.delete(f"{path}/{created['id']}", headers=api.auth(alice)).status_code == 204
    assert api.client.get(path, headers=api.auth(alice)).json() == []
    assert api.client.delete(f"{path}/{created['id']}", headers=api.auth(alice)).status_code == 404


@pytest.mark.parametrize(
    "path, payload",
    [("/api/education", EDUCATION), ("/api/experience", EXPERIENCE), ("/api/skills", {"skill_name": "Go"})],
)
def test_other_users_cannot_see_change_or_delete_records(api, alice, bob, path, payload):
    created = create(api, alice, path, payload)
    record = f"{path}/{created['id']}"
    assert api.client.get(path, headers=api.auth(bob)).json() == []
    assert api.client.put(record, json={}, headers=api.auth(bob)).status_code == 404
    first_key = next(iter(payload))
    assert api.client.put(record, json={first_key: payload[first_key]}, headers=api.auth(bob)).status_code == 404
    assert api.client.delete(record, headers=api.auth(bob)).status_code == 404
    assert api.client.get(path, headers=api.auth(alice)).json()[0] == created  # untouched


@pytest.mark.parametrize("path, payload", [("/api/education", EDUCATION), ("/api/skills", {"skill_name": "Go"})])
def test_user_id_in_body_is_rejected(api, alice, bob, path, payload):
    response = api.client.post(path, json={**payload, "user_id": str(bob.id)}, headers=api.auth(alice))
    assert response.status_code == 422
    assert not api.store.rows(path.rsplit("/", 1)[1])


def test_education_ordering_and_validation(api, alice):
    create(api, alice, "/api/education", {**EDUCATION, "degree": "Diploma", "graduation_year": 2018})
    create(api, alice, "/api/education", {**EDUCATION, "degree": "M.E", "graduation_year": 2024})
    create(api, alice, "/api/education", {**EDUCATION, "degree": "Course", "graduation_year": None})
    degrees = [e["degree"] for e in api.client.get("/api/education", headers=api.auth(alice)).json()]
    assert degrees == ["M.E", "Diploma", "Course"]  # latest first, unknown year last
    for bad in ({"degree": ""}, {"institution": None}, {"graduation_year": 1900}, {"cgpa": 101}):
        assert api.client.post("/api/education", json={**EDUCATION, **bad}, headers=api.auth(alice)).status_code == 422


def test_experience_rules(api, alice):
    headers = api.auth(alice)
    bad_dates = {**EXPERIENCE, "end_date": "2021-01-01"}
    assert api.client.post("/api/experience", json=bad_dates, headers=headers).status_code == 422
    current_with_end = {**EXPERIENCE, "is_current": True, "end_date": "2023-01-01"}
    assert api.client.post("/api/experience", json=current_with_end, headers=headers).status_code == 422
    assert api.client.post("/api/experience", json={**EXPERIENCE, "employment_type": "gig"}, headers=headers).status_code == 422

    job = create(api, alice, "/api/experience", {**EXPERIENCE, "end_date": "2023-06-30"})
    # Marking it current clears the end date automatically.
    current = api.client.put(f"/api/experience/{job['id']}", json={"is_current": True}, headers=headers).json()
    assert current["is_current"] is True and current["end_date"] is None
    # Combined with the saved start date, this end date breaks the database rule -> friendly 422.
    api.client.put(f"/api/experience/{job['id']}", json={"is_current": False}, headers=headers)
    response = api.client.put(f"/api/experience/{job['id']}", json={"end_date": "2020-01-01"}, headers=headers)
    assert response.status_code == 422
    assert response.json()["detail"] == "end_date cannot be before start_date"


def test_experience_is_listed_newest_first(api, alice):
    create(api, alice, "/api/experience", {**EXPERIENCE, "company_name": "Old", "start_date": "2019-01-01"})
    create(api, alice, "/api/experience", {**EXPERIENCE, "company_name": "New", "start_date": "2023-01-01"})
    names = [e["company_name"] for e in api.client.get("/api/experience", headers=api.auth(alice)).json()]
    assert names == ["New", "Old"]


def test_duplicate_skills_are_refused_ignoring_case_and_spaces(api, alice, bob):
    create(api, alice, "/api/skills", {"skill_name": "Python"})
    response = api.client.post("/api/skills", json={"skill_name": "  python "}, headers=api.auth(alice))
    assert response.status_code == 409
    assert response.json()["detail"] == "You already have the skill 'Python'"
    create(api, bob, "/api/skills", {"skill_name": "Python"})  # other users are independent


def test_renaming_a_skill_to_an_existing_name_is_refused(api, alice):
    create(api, alice, "/api/skills", {"skill_name": "Python"})
    java = create(api, alice, "/api/skills", {"skill_name": "Java"})
    response = api.client.put(f"/api/skills/{java['id']}", json={"skill_name": "PYTHON"}, headers=api.auth(alice))
    assert response.status_code == 409
    same = api.client.put(f"/api/skills/{java['id']}", json={"skill_name": "java"}, headers=api.auth(alice))
    assert same.status_code == 200  # renaming to itself (different case) is fine


def test_skill_validation(api, alice):
    for bad in ({"skill_name": ""}, {"skill_name": "x" * 101}, {"skill_name": "Go", "proficiency_level": "guru"},
                {"skill_name": "Go", "category": "x" * 51}):
        assert api.client.post("/api/skills", json=bad, headers=api.auth(alice)).status_code == 422
    skill = create(api, alice, "/api/skills", {"skill_name": "Go"})
    assert api.client.put(f"/api/skills/{skill['id']}", json={"skill_name": None}, headers=api.auth(alice)).status_code == 422


def test_update_unknown_id_is_404(api, alice):
    response = api.client.put(f"/api/education/{uuid.uuid4()}", json={"cgpa": 7}, headers=api.auth(alice))
    assert response.status_code == 404
