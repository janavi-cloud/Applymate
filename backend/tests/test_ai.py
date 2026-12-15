"""AI question analysis and answer drafting.

Everything here runs offline. Route tests use FakeGemini, which records exactly
what would have been sent; GeminiService tests use a fake SDK client. No real
Gemini call is made and no real profile data is used.
"""

import json
import types as pytypes

import httpx
import httpx2
import pytest
from google.genai import errors as genai_errors

from app.errors import BadGatewayError, GatewayTimeoutError, RateLimitError, ServiceUnavailableError
from app.schemas.ai import AIAnswerDraft, AIQuestionAnalysis
from app.services import answer_service
from app.services.gemini_service import GeminiService
from app.utils.rate_limit import RateLimiter

# Synthetic test identity. None of these values may ever appear in a prompt.
PRIVATE_VALUES = ["Alice Mary Smith", "alice@example.com", "+91 90000 00000", "1999-04-05",
                  "linkedin.com/in/alice", "github.com/alice"]
DRAFT = {"answer": "I enjoy building reliable APIs.", "used_facts": ["Developer at Acme"],
         "missing_information": [], "needs_user_input": False}


@pytest.fixture
def profile(api, alice):
    headers = api.auth(alice)
    api.client.put("/api/profile/me", headers=headers, json={
        "full_name": "Alice Mary Smith", "phone": "+91 90000 00000", "date_of_birth": "1999-04-05",
        "location": "Chennai", "current_ctc": 450000, "expected_ctc": 600000, "total_experience": 2.5,
        "notice_period": 30, "linkedin_url": "https://linkedin.com/in/alice",
        "github_url": "https://github.com/alice", "professional_summary": "Backend developer."})
    api.client.post("/api/experience", headers=headers, json={
        "company_name": "Acme", "designation": "Developer", "start_date": "2022-07-01", "is_current": True,
        "description": "Built REST APIs with FastAPI."})
    api.client.post("/api/education", headers=headers, json={
        "degree": "B.E", "institution": "Example University", "graduation_year": 2022, "cgpa": 8.4})
    api.client.post("/api/skills", headers=headers, json={"skill_name": "Python", "proficiency_level": "advanced"})
    api.client.put("/api/profile/preferences", headers=headers,
                   json={"preferred_locations": ["Bengaluru"], "preferred_work_mode": ["hybrid"]})
    return headers


def sent_prompt(api, index=-1) -> dict:
    return json.loads(api.gemini.calls[index]["prompt"])


def assert_no_private_values(api):
    for call in api.gemini.calls:
        for value in PRIVATE_VALUES:
            assert value not in call["prompt"], f"{value!r} was sent to Gemini"


# -- analyze-question ------------------------------------------------------------


def test_rule_matched_question_does_not_call_gemini(api, alice):
    response = api.client.post("/api/ai/analyze-question", json={"question": "What is your expected CTC?"},
                               headers=api.auth(alice))
    assert response.status_code == 200
    assert response.json() == {
        "category": "salary_expected", "answer_format": "number", "profile_fields": ["expected_ctc"],
        "can_answer_from_profile": False, "needs_user_input": True, "missing_information": ["Expected CTC"],
        "method": "rules",
    }
    assert api.gemini.calls == []


def test_rule_matched_question_answerable_from_profile(api, alice, profile):
    body = api.client.post("/api/ai/analyze-question", json={"question": "Notice period?"}, headers=profile).json()
    assert body["can_answer_from_profile"] is True and body["needs_user_input"] is False
    assert api.gemini.calls == []


def test_work_authorization_always_needs_the_user(api, alice, profile):
    body = api.client.post("/api/ai/analyze-question", json={"question": "Do you require visa sponsorship?"},
                           headers=profile).json()
    assert body["category"] == "work_authorization" and body["answer_format"] == "yes_no"
    assert body["needs_user_input"] is True and "visa" in body["missing_information"][0]


def test_unmatched_question_sends_only_question_and_job_title(api, alice, profile):
    api.gemini.respond_with({"category": "other", "answer_format": "long_text", "profile_fields": []})
    payload = {"question": "Which of our products have you used?", "job_title": "Backend Developer",
               "company_name": "Confidential Corp", "job_description": "Internal job description text"}
    body = api.client.post("/api/ai/analyze-question", json=payload, headers=profile).json()

    assert body["method"] == "ai" and body["category"] == "other"
    assert body["can_answer_from_profile"] is False and body["needs_user_input"] is False
    call = api.gemini.calls[0]
    assert call["schema"] is AIQuestionAnalysis
    assert call["system_instruction"] == answer_service.ANALYZE_INSTRUCTION
    assert sent_prompt(api) == {"QUESTION": "Which of our products have you used?", "JOB_TITLE": "Backend Developer"}
    assert "Confidential Corp" not in call["prompt"] and "Internal job description" not in call["prompt"]
    assert_no_private_values(api)


def test_ai_classification_checks_missing_profile_values(api, alice):
    api.gemini.respond_with({"category": "skills", "answer_format": "short_text", "profile_fields": ["skills"]})
    body = api.client.post("/api/ai/analyze-question", json={"question": "Which of our products have you used?"},
                           headers=api.auth(alice)).json()
    assert body["profile_fields"] == ["skills"]
    assert body["needs_user_input"] is True and body["missing_information"] == ["Skills"]


def test_ai_classification_outside_the_allowed_values_is_a_502(api, alice):
    api.gemini.respond_with({"category": "astrology", "answer_format": "long_text", "profile_fields": []})
    response = api.client.post("/api/ai/analyze-question", json={"question": "Which of our products have you used?"},
                               headers=api.auth(alice))
    assert response.status_code == 502 and response.json()["code"] == "bad_upstream_response"


def test_job_title_comes_from_my_application(api, alice):
    headers = api.auth(alice)
    application = api.client.post("/api/applications", headers=headers, json={
        "company_name": "Acme", "job_title": "Data Engineer"}).json()
    api.gemini.respond_with({"category": "other", "answer_format": "long_text", "profile_fields": []})
    api.client.post("/api/ai/analyze-question", headers=headers, json={
        "question": "Which of our products have you used?", "application_id": application["id"]})
    assert sent_prompt(api)["JOB_TITLE"] == "Data Engineer"


def test_another_users_application_is_not_found(api, alice, bob):
    bobs = api.client.post("/api/applications", headers=api.auth(bob), json={
        "company_name": "Bob Co", "job_title": "Secret Role"}).json()
    for path in ("/api/ai/analyze-question", "/api/ai/generate-answer"):
        response = api.client.post(path, headers=api.auth(alice), json={
            "question": "Which of our products have you used?", "application_id": bobs["id"]})
        assert response.status_code == 404
    assert api.gemini.calls == []


# -- generate-answer ---------------------------------------------------------------


def test_generate_answer_returns_a_draft_for_approval(api, alice, profile):
    api.gemini.respond_with(DRAFT)
    response = api.client.post("/api/ai/generate-answer", headers=profile,
                               json={"question": "Why do you want to join us?", "job_title": "Backend Developer"})
    assert response.status_code == 200
    assert response.json() == {
        "answer": "I enjoy building reliable APIs.", "length": "short", "used_facts": ["Developer at Acme"],
        "missing_information": [], "needs_user_input": False, "requires_approval": True,
        "model": "fake-gemini-model",
    }
    call = api.gemini.calls[0]
    assert call["schema"] is AIAnswerDraft and call["system_instruction"] == answer_service.ANSWER_INSTRUCTION
    prompt = sent_prompt(api)
    assert prompt["QUESTION"] == "Why do you want to join us?" and prompt["ANSWER_LENGTH"] == "short"
    assert prompt["JOB"] == {"title": "Backend Developer"}
    facts = prompt["CANDIDATE_FACTS"]
    assert facts["work_experience"][0]["company"] == "Acme"
    assert facts["skills"] == [{"name": "Python", "proficiency": "advanced"}]
    # A motivation question needs no salary, location or grades.
    for key in ("current_ctc_per_year", "expected_ctc_per_year", "current_location", "preferred_locations"):
        assert key not in facts
    assert "cgpa_or_percentage" not in facts["education"][0]
    assert "450000" not in call["prompt"] and "Chennai" not in call["prompt"]
    assert_no_private_values(api)
    # Drafts are never saved.
    assert not api.store.rows("application_answers")


def test_salary_question_sends_salary_but_no_location(api, alice, profile):
    api.gemini.respond_with(DRAFT)
    api.client.post("/api/ai/generate-answer", headers=profile, json={"question": "What is your expected CTC?"})
    facts = sent_prompt(api)["CANDIDATE_FACTS"]
    assert facts["expected_ctc_per_year"] == "600000 INR" and facts["current_ctc_per_year"] == "450000 INR"
    assert "current_location" not in facts
    assert_no_private_values(api)


def test_relocation_question_sends_location_but_no_salary(api, alice, profile):
    api.gemini.respond_with(DRAFT)
    api.client.post("/api/ai/generate-answer", headers=profile,
                    json={"question": "Are you willing to relocate to Pune?"})
    facts = sent_prompt(api)["CANDIDATE_FACTS"]
    assert facts["current_location"] == "Chennai" and facts["preferred_locations"] == ["Bengaluru"]
    assert "expected_ctc_per_year" not in facts
    assert_no_private_values(api)


def test_education_question_includes_grades(api, alice, profile):
    api.gemini.respond_with(DRAFT)
    api.client.post("/api/ai/generate-answer", headers=profile, json={"question": "What was your CGPA?"})
    assert sent_prompt(api)["CANDIDATE_FACTS"]["education"][0]["cgpa_or_percentage"] == 8.4


def test_empty_profile_without_notes_does_not_call_gemini(api, alice):
    body = api.client.post("/api/ai/generate-answer", headers=api.auth(alice),
                           json={"question": "Tell us about yourself"}).json()
    assert body["answer"] is None and body["needs_user_input"] is True and body["model"] is None
    assert "profile is empty" in body["missing_information"][0]
    assert api.gemini.calls == []


def test_user_notes_alone_are_enough_to_ask(api, alice):
    api.gemini.respond_with(DRAFT)
    api.client.post("/api/ai/generate-answer", headers=api.auth(alice), json={
        "question": "Tell us about yourself", "length": "detailed", "user_notes": "I mentor juniors."})
    prompt = sent_prompt(api)
    assert prompt["USER_NOTES"] == "I mentor juniors." and prompt["CANDIDATE_FACTS"] == {}
    assert prompt["ANSWER_LENGTH"] == "detailed"


@pytest.mark.parametrize(
    "draft",
    [
        {**DRAFT, "needs_user_input": True, "missing_information": ["Your reason for leaving"]},
        {**DRAFT, "answer": "   "},
        {**DRAFT, "answer": None},
    ],
)
def test_model_asking_for_input_never_returns_an_answer(api, alice, profile, draft):
    api.gemini.respond_with(draft)
    body = api.client.post("/api/ai/generate-answer", headers=profile,
                           json={"question": "Why are you leaving your current job?"}).json()
    assert body["answer"] is None and body["needs_user_input"] is True


def test_long_saved_job_description_is_trimmed(api, alice, profile):
    application = api.repo(alice).insert_row("job_applications", {
        "company_name": "Acme", "job_title": "Developer", "job_description": "x" * 25_000})
    api.gemini.respond_with(DRAFT)
    api.client.post("/api/ai/generate-answer", headers=profile, json={
        "question": "Why do you want to join us?", "application_id": application["id"]})
    assert len(sent_prompt(api)["JOB"]["description"]) == answer_service.MAX_JOB_DESCRIPTION_CHARS


@pytest.mark.parametrize(
    "payload",
    [
        {"question": ""}, {"question": "   "}, {"question": "q" * 2001},
        {"question": "Why?", "length": "medium"}, {"question": "Why?", "user_notes": "n" * 2001},
        {"question": "Why?", "job_description": "d" * 20_001}, {"question": "Why?", "application_id": "abc"},
        {"question": "Why?", "temperature": 2},
    ],
)
def test_validation(api, alice, payload):
    response = api.client.post("/api/ai/generate-answer", headers=api.auth(alice), json=payload)
    assert response.status_code == 422 and response.json()["code"] == "validation_error"
    assert api.gemini.calls == []


@pytest.mark.parametrize(
    "error, status, code",
    [
        (RateLimitError("The AI usage limit has been reached.", code="ai_quota"), 429, "ai_quota"),
        (GatewayTimeoutError("The AI took too long to answer."), 504, "upstream_timeout"),
        (BadGatewayError("The AI returned an unusable answer."), 502, "bad_upstream_response"),
        (ServiceUnavailableError("The AI service is unavailable."), 503, "service_unavailable"),
    ],
)
def test_ai_errors_reach_the_client(api, alice, profile, error, status, code):
    api.gemini.respond_with(error)
    response = api.client.post("/api/ai/generate-answer", headers=profile, json={"question": "Why us?"})
    assert response.status_code == status and response.json()["code"] == code
    assert response.json()["request_id"]


def test_per_user_ai_rate_limit(api, alice, bob):
    api.app.state.ai_rate_limiter = RateLimiter(limit=2, window_seconds=60)
    question = {"question": "What is your expected CTC?"}
    for _ in range(2):
        assert api.client.post("/api/ai/analyze-question", headers=api.auth(alice), json=question).status_code == 200
    blocked = api.client.post("/api/ai/analyze-question", headers=api.auth(alice), json=question)
    assert blocked.status_code == 429 and blocked.json()["code"] == "rate_limited"
    assert int(blocked.headers["Retry-After"]) > 0
    assert api.client.post("/api/ai/analyze-question", headers=api.auth(bob), json=question).status_code == 200


# -- GeminiService with a fake SDK client ------------------------------------------


class FakeModels:
    def __init__(self, outcome):
        self.outcome = outcome
        self.calls = []

    def generate_content(self, *, model, contents, config):
        self.calls.append({"model": model, "contents": contents, "config": config})
        if isinstance(self.outcome, Exception):
            raise self.outcome
        return self.outcome


def service_with(outcome):
    client = pytypes.SimpleNamespace(models=FakeModels(outcome))
    return GeminiService("test-gemini-key", "test-model", client=client), client.models


def call(service):
    return service.generate_json(system_instruction="sys", prompt="{}", schema=AIQuestionAnalysis)


VALID = {"category": "skills", "answer_format": "short_text", "profile_fields": ["skills"]}


def test_service_sends_structured_request():
    service, models = service_with(pytypes.SimpleNamespace(parsed=None, text=json.dumps(VALID)))
    result = call(service)
    assert result == AIQuestionAnalysis(**VALID)
    sent = models.calls[0]
    assert sent["model"] == "test-model" and sent["contents"] == "{}"
    config = sent["config"]
    assert config.system_instruction == "sys" and config.response_mime_type == "application/json"
    assert config.response_schema is AIQuestionAnalysis and config.max_output_tokens == 2048
    assert config.thinking_config.thinking_level.name == "LOW"


def test_service_accepts_parsed_objects():
    parsed = AIQuestionAnalysis(**VALID)
    service, _ = service_with(pytypes.SimpleNamespace(parsed=parsed, text=None))
    assert call(service) is parsed


@pytest.mark.parametrize("text", ["not json", "", json.dumps({**VALID, "category": "astrology"}), "{}"])
def test_service_rejects_unusable_output(text):
    service, _ = service_with(pytypes.SimpleNamespace(parsed=None, text=text))
    with pytest.raises(Exception) as caught:
        call(service)
    assert caught.value.status_code == 502 and caught.value.code == "bad_upstream_response"


@pytest.mark.parametrize(
    "error, status, code",
    [
        (genai_errors.ClientError(429, {"error": {"code": 429, "message": "quota", "status": "RESOURCE_EXHAUSTED"}}),
         429, "ai_quota"),
        (genai_errors.ClientError(401, {"error": {"code": 401, "message": "bad key"}}), 503, "service_unavailable"),
        (genai_errors.ClientError(403, {"error": {"code": 403, "message": "denied"}}), 503, "service_unavailable"),
        (genai_errors.ClientError(404, {"error": {"code": 404, "message": "no model"}}), 503, "service_unavailable"),
        (genai_errors.ClientError(400, {"error": {"code": 400, "message": "bad"}}), 502, "bad_upstream_response"),
        (genai_errors.ServerError(500, {"error": {"code": 500, "message": "oops"}}), 503, "service_unavailable"),
        (genai_errors.ServerError(504, {"error": {"code": 504, "message": "slow"}}), 504, "upstream_timeout"),
        (httpx.ReadTimeout("timed out"), 504, "upstream_timeout"),
        (httpx.ConnectError("refused"), 503, "service_unavailable"),
        # google-genai actually sends requests with httpx2, whose errors are separate classes
        (httpx2.ReadTimeout("timed out"), 504, "upstream_timeout"),
        (httpx2.ConnectTimeout("timed out"), 504, "upstream_timeout"),
        (httpx2.ConnectError("refused"), 503, "service_unavailable"),
        (httpx2.RemoteProtocolError("dropped"), 503, "service_unavailable"),
    ],
)
def test_service_error_mapping(error, status, code):
    service, _ = service_with(error)
    with pytest.raises(Exception) as caught:
        call(service)
    assert (caught.value.status_code, caught.value.code) == (status, code)


def test_service_errors_do_not_leak_details(caplog):
    service, _ = service_with(genai_errors.ClientError(400, {"error": {"code": 400, "message": "prompt was: secret"}}))
    with pytest.raises(Exception) as caught:
        call(service)
    assert "secret" not in caught.value.detail
    assert "secret" not in caplog.text


def test_service_without_key_is_unavailable_and_never_shows_the_key():
    with pytest.raises(Exception) as caught:
        GeminiService("", "test-model").generate_json(system_instruction="s", prompt="{}", schema=AIQuestionAnalysis)
    assert caught.value.status_code == 503
    assert "test-gemini-key" not in repr(GeminiService("test-gemini-key", "test-model"))


def test_real_sdk_client_is_blocked_from_the_network_in_tests():
    """Guards the guard: the real google-genai client must hit the offline network block."""
    service = GeminiService("test-gemini-key", "test-model")
    with pytest.raises(AssertionError, match="real network request"):
        call(service)


def test_route_uses_service_error_mapping(api, alice, profile):
    service, _ = service_with(genai_errors.ClientError(429, {"error": {"code": 429, "message": "quota"}}))
    api.app.state.gemini = service
    response = api.client.post("/api/ai/generate-answer", headers=profile, json={"question": "Why us?"})
    assert response.status_code == 429 and response.json()["code"] == "ai_quota"
