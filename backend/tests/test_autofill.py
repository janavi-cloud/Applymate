"""Form-field detection and mapping."""

import pytest

from app.services import field_rules
from app.services.field_rules import FieldDescription


def describe(label=None, *, tag="input", input_type="text", name=None, element_id=None, placeholder=None,
             aria_label=None, nearby_text=None):
    return FieldDescription(tag=tag, input_type=input_type, label=label, placeholder=placeholder,
                            aria_label=aria_label, name=name, element_id=element_id, nearby_text=nearby_text)


@pytest.mark.parametrize(
    "label, expected",
    [
        ("Full Name", "full_name"), ("Name", "full_name"), ("First Name", "first_name"),
        ("Surname", "last_name"), ("Email Address", "email"), ("E-mail", "email"),
        ("Mobile Number", "phone"), ("Date of Birth", "date_of_birth"), ("Current Location", "location"),
        ("City", "location"), ("LinkedIn Profile URL", "linkedin_url"), ("GitHub", "github_url"),
        ("Portfolio / Website", "portfolio_url"), ("Current CTC (LPA)", "current_ctc"),
        ("Expected CTC", "expected_ctc"), ("Salary expectations", "expected_ctc"),
        ("Total Experience (Years)", "total_experience"), ("Years of experience", "total_experience"),
        ("Notice Period (in days)", "notice_period"), ("How soon can you join?", "notice_period"),
        ("Key Skills", "skills"), ("Current Company", "current_company"),
        ("Current Designation", "current_designation"), ("Highest Qualification", "highest_qualification"),
        ("College Name", "institution"), ("Year of Passing", "graduation_year"), ("CGPA", "cgpa"),
        ("Preferred Location", "preferred_locations"), ("Professional Summary", "professional_summary"),
    ],
)
def test_labels_map_to_profile_fields(label, expected):
    result = field_rules.classify_field(describe(label))
    assert (result.kind, result.profile_field) == ("profile", expected)
    assert result.confidence == 0.9


def test_name_and_id_attributes_are_a_weaker_signal():
    result = field_rules.classify_field(describe(name="candidate_firstName"))
    assert result.profile_field == "first_name" and result.confidence == 0.7


def test_input_types_email_and_tel():
    assert field_rules.classify_field(describe(input_type="email")).profile_field == "email"
    assert field_rules.classify_field(describe(input_type="tel")).profile_field == "phone"


@pytest.mark.parametrize(
    "field",
    [
        describe("Password", input_type="password"),
        describe("Upload resume", input_type="file"),
        describe("I agree to the terms", input_type="checkbox"),
        describe("Enter the CAPTCHA"),
        describe("OTP"),
        describe("Aadhaar Number"),
        describe("PAN Number"),
        describe("Bank account"),
        describe(None, input_type="hidden", name="csrf"),
    ],
)
def test_sensitive_and_unsafe_fields_are_never_mapped(field):
    assert field_rules.classify_field(field).kind == "unsupported"


@pytest.mark.parametrize(
    "field",
    [
        describe("Why do you want to join us?", tag="textarea"),
        describe("Describe your experience with microservices", tag="textarea"),
        describe("Tell us about a time you resolved a conflict"),
        describe("Anything else you would like the hiring team to know about your application and background?"),
    ],
)
def test_open_questions_are_custom_questions(field):
    assert field_rules.classify_field(field).kind == "custom_question"


def test_unknown_fields():
    assert field_rules.classify_field(describe("Favourite colour")).kind == "unknown"


def test_detect_endpoint_summarises(api, alice):
    fields = [
        {"field_id": "a", "label": "Full Name"},
        {"field_id": "b", "label": "Why us?", "tag": "textarea"},
        {"field_id": "c", "input_type": "password", "label": "Password"},
        {"field_id": "d", "label": "Favourite colour"},
    ]
    body = api.client.post("/api/autofill/detect", json={"fields": fields}, headers=api.auth(alice)).json()
    assert [f["kind"] for f in body["fields"]] == ["profile", "custom_question", "unsupported", "unknown"]
    assert body["fields"][0]["profile_field_label"] == "Full name"
    assert body["summary"] == {"total": 4, "profile": 1, "custom_question": 1, "unsupported": 1, "unknown": 1}


@pytest.mark.parametrize(
    "payload",
    [
        {"fields": []},
        {"fields": [{"field_id": str(i)} for i in range(201)]},
        {"fields": [{"field_id": "a", "options": ["x"] * 101}]},
        {"fields": [{"field_id": "a", "value": "typed secret"}]},  # values are never accepted
        {"fields": [{"field_id": "a", "tag": "iframe"}]},
    ],
)
def test_detect_validation(api, alice, payload):
    assert api.client.post("/api/autofill/detect", json=payload, headers=api.auth(alice)).status_code == 422


@pytest.fixture
def filled_profile(api, alice):
    headers = api.auth(alice)
    api.client.put("/api/profile/me", headers=headers, json={
        "full_name": "Alice Mary Smith", "email": "alice@example.com", "phone": "+91 90000 00000",
        "date_of_birth": "1999-04-05", "location": "Chennai", "current_ctc": 450000, "expected_ctc": 600000,
        "total_experience": 2.5, "notice_period": 30, "linkedin_url": "https://linkedin.com/in/alice"})
    api.client.post("/api/experience", headers=headers, json={
        "company_name": "Old Co", "designation": "Intern", "start_date": "2020-01-01", "end_date": "2020-06-30"})
    api.client.post("/api/experience", headers=headers, json={
        "company_name": "Acme", "designation": "Developer", "start_date": "2022-07-01", "is_current": True})
    api.client.post("/api/education", headers=headers, json={
        "degree": "B.E", "specialization": "CSE", "institution": "Example University", "graduation_year": 2022,
        "cgpa": 8.4})
    for skill in ("Python", "FastAPI"):
        api.client.post("/api/skills", headers=headers, json={"skill_name": skill})
    api.client.put("/api/profile/preferences", headers=headers,
                   json={"preferred_locations": ["Chennai", "Bengaluru"], "preferred_work_mode": ["hybrid"]})
    return headers


def map_one(api, headers, **field):
    body = api.client.post("/api/autofill/map-fields", json={"fields": [{"field_id": "f", **field}]},
                           headers=headers).json()
    return body["mappings"][0]


@pytest.mark.parametrize(
    "field, value",
    [
        ({"label": "Full Name"}, "Alice Mary Smith"),
        ({"label": "First Name"}, "Alice"),
        ({"label": "Last Name"}, "Mary Smith"),
        ({"label": "Email", "input_type": "email"}, "alice@example.com"),
        ({"label": "Current CTC (LPA)"}, "4.5"),
        ({"label": "Current CTC (per month)"}, "37500"),
        ({"label": "Expected CTC"}, "600000"),
        ({"label": "Total experience (years)"}, "2.5"),
        ({"label": "Total experience in months"}, "30"),
        ({"label": "Notice period (days)", "input_type": "number"}, "30"),
        ({"label": "Notice period (months)"}, "1"),
        ({"label": "Notice period"}, "30 days"),
        ({"label": "Date of birth", "input_type": "date"}, "1999-04-05"),
        ({"label": "Date of birth", "placeholder": "DD/MM/YYYY"}, "05/04/1999"),
        ({"label": "Date of birth", "placeholder": "MM/DD/YYYY"}, "04/05/1999"),
        ({"label": "Key skills"}, "Python, FastAPI"),
        ({"label": "Current company"}, "Acme"),
        ({"label": "Current designation"}, "Developer"),
        ({"label": "Highest qualification"}, "B.E (CSE)"),
        ({"label": "Year of passing"}, "2022"),
        ({"label": "CGPA"}, "8.4"),
        ({"label": "Preferred locations"}, "Chennai, Bengaluru"),
    ],
)
def test_map_fields_formats_values(api, filled_profile, field, value):
    mapping = map_one(api, filled_profile, **field)
    assert mapping["status"] == "ready", mapping
    assert mapping["value"] == value


def test_salary_display_is_human_readable(api, filled_profile):
    mapping = map_one(api, filled_profile, label="Current CTC")
    assert mapping["display_value"] == "4.5 LPA (₹4,50,000 per year)"


@pytest.mark.parametrize(
    "label, options, chosen",
    [
        ("Notice period", ["Immediate", "15 days or less", "1 month", "2 months", "3 months or more"], "1 month"),
        ("Notice period", ["0-15 days", "16-30 days", "31-60 days"], "16-30 days"),
        ("Total experience", ["Fresher", "0-1 years", "1-3 years", "3-5 years", "5+ years"], "1-3 years"),
        ("Current CTC", ["Below 3 LPA", "3-5 LPA", "5-10 LPA", "10+ LPA"], "3-5 LPA"),
        ("Expected CTC (LPA)", ["4.5", "6", "8"], "6"),
        ("Current Location", ["Mumbai", "Chennai", "Delhi"], "Chennai"),
        ("Preferred work mode", ["Remote", "Hybrid", "Onsite"], "Hybrid"),
    ],
)
def test_map_fields_chooses_matching_option(api, filled_profile, label, options, chosen):
    mapping = map_one(api, filled_profile, label=label, tag="select", options=options)
    assert (mapping["status"], mapping["value"]) == ("ready", chosen)


def test_no_matching_option_is_reported_not_guessed(api, filled_profile):
    mapping = map_one(api, filled_profile, label="Notice period", tag="select", options=["Immediate", "90 days"])
    assert mapping["status"] == "no_matching_option" and mapping["value"] is None
    assert mapping["display_value"] == "30 days"


def test_statuses_for_missing_values_questions_and_unsupported(api, alice):
    headers = api.auth(alice)
    fields = [
        {"field_id": "phone", "label": "Phone"},
        {"field_id": "why", "label": "Why do you want this job?", "tag": "textarea"},
        {"field_id": "otp", "label": "Enter OTP"},
        {"field_id": "pet", "label": "Pet's name"},
        {"field_id": "email", "label": "Email"},
    ]
    body = api.client.post("/api/autofill/map-fields", json={"fields": fields}, headers=headers).json()
    statuses = {m["field_id"]: m["status"] for m in body["mappings"]}
    assert statuses == {"phone": "missing_profile_value", "why": "needs_answer", "otp": "unsupported",
                        "pet": "unmapped", "email": "ready"}
    assert body["ready"] == 1 and body["needs_attention"] == 4


def test_map_fields_uses_only_the_callers_data(api, filled_profile, bob):
    mapping = map_one(api, api.auth(bob), label="Full Name")
    assert mapping["status"] == "missing_profile_value" and mapping["value"] is None
