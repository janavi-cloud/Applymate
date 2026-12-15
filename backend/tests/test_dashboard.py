"""GET /api/dashboard/stats and the profile-completion checklist."""

import datetime

from app.services import dashboard_service


def add_application(api, user, **values):
    payload = {"company_name": "Acme", "job_title": "Developer", **values}
    response = api.client.post("/api/applications", json=payload, headers=api.auth(user))
    assert response.status_code == 201, response.text
    return response.json()


def test_empty_dashboard(api, alice):
    body = api.client.get("/api/dashboard/stats", headers=api.auth(alice)).json()
    apps = body["applications"]
    assert apps["total"] == 0 and apps["submitted"] == 0 and apps["interview_conversion"] == 0.0
    assert set(apps["by_status"]) == set(dashboard_service.ALL_STATUSES)
    assert len(apps["monthly"]) == 6
    assert body["recent_applications"] == [] and body["upcoming_follow_ups"] == []
    completion = body["profile_completion"]
    assert completion["total"] == 15 and completion["completed"] == 1  # e-mail copied at sign-up
    assert "Full name" in completion["missing"]


def test_counts_conversion_and_recent(api, alice, bob):
    today = datetime.date.today()
    add_application(api, alice, application_platform="linkedin")
    add_application(api, alice, application_status="applied", application_date=today.isoformat(),
                    application_platform="naukri")
    add_application(api, alice, application_status="interview", application_date=today.isoformat())
    add_application(api, alice, application_status="rejected", application_date=today.isoformat(),
                    follow_up_date=(today + datetime.timedelta(days=3)).isoformat())
    add_application(api, alice, application_status="selected", application_date="2020-01-15",
                    follow_up_date=(today + datetime.timedelta(days=1)).isoformat())
    add_application(api, alice, follow_up_date=(today + datetime.timedelta(days=2)).isoformat(),
                    company_name="FollowUp Ltd")
    add_application(api, bob, application_status="applied", application_date=today.isoformat())

    body = api.client.get("/api/dashboard/stats", headers=api.auth(alice)).json()
    apps = body["applications"]
    assert apps["total"] == 6
    assert apps["submitted"] == 4
    assert apps["by_status"]["saved"] == 2 and apps["by_status"]["interview"] == 1
    assert apps["by_platform"]["linkedin"] == 1 and apps["by_platform"]["unspecified"] == 4
    assert apps["interview_conversion"] == 50.0  # (interview + selected) / submitted
    this_month = today.strftime("%Y-%m")
    assert apps["monthly"][-1] == {"month": this_month, "count": 3}  # the 2020 one is outside 6 months
    assert len(body["recent_applications"]) == 5
    # rejected/selected applications are closed: no follow-up reminder for them
    assert [a["company_name"] for a in body["upcoming_follow_ups"]] == ["FollowUp Ltd"]


def test_month_keys_cross_year_boundary():
    assert dashboard_service._month_keys(datetime.date(2026, 2, 10), 4) == ["2025-11", "2025-12", "2026-01", "2026-02"]


def test_profile_completion_counts_every_item(api, alice):
    headers = api.auth(alice)
    api.client.put("/api/profile/me", headers=headers, json={
        "full_name": "Alice", "phone": "1", "location": "Chennai", "professional_summary": "x",
        "total_experience": 2, "current_ctc": 1, "expected_ctc": 2, "notice_period": 30,
        "linkedin_url": "https://linkedin.com/in/a"})
    api.client.post("/api/education", headers=headers, json={"degree": "B.E", "institution": "X"})
    api.client.post("/api/experience", headers=headers,
                    json={"company_name": "A", "designation": "B", "start_date": "2023-01-01"})
    api.client.post("/api/skills", headers=headers, json={"skill_name": "Go"})
    api.client.put("/api/profile/preferences", headers=headers, json={"preferred_roles": ["Dev"]})
    completion = api.client.get("/api/dashboard/stats", headers=headers).json()["profile_completion"]
    assert completion["missing"] == ["An uploaded resume"]
    assert completion["percent"] == 93


def test_fresher_does_not_need_experience(api, alice):
    api.client.put("/api/profile/me", headers=api.auth(alice), json={"total_experience": 0})
    missing = api.client.get("/api/dashboard/stats", headers=api.auth(alice)).json()["profile_completion"]["missing"]
    assert not any("experience entry" in item for item in missing)
