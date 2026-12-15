"""POST /api/voice/normalize and the transcript interpreter."""

import pytest

from app.services.voice_service import _words_to_digits, normalise_transcript


@pytest.mark.parametrize(
    "spoken, digits",
    [
        ("four point five lakhs", "4.5 lakhs"),
        ("two and a half years", "2.5 years"),
        ("one hundred and twenty days", "120 days"),
        ("twenty five thousand", "25 thousand"),
        ("nine eight four", "9 8 4"),
        ("ninety nine", "99"),
    ],
)
def test_number_words(spoken, digits):
    assert _words_to_digits(spoken) == digits


@pytest.mark.parametrize(
    "transcript, field_hint, field, value, display",
    [
        ("My expected salary is four point five lakhs per annum.", None, "expected_ctc", 450000, "4.5 LPA (₹4,50,000 per year)"),
        ("I am currently drawing 6 LPA", None, "current_ctc", 600000, "6 LPA (₹6,00,000 per year)"),
        ("four lakh fifty thousand", "expected_ctc", "expected_ctc", 450000, "4.5 LPA (₹4,50,000 per year)"),
        ("1.2 crore", "expected_ctc", "expected_ctc", 12000000, "120 LPA (₹1,20,00,000 per year)"),
        ("My notice period is thirty days", None, "notice_period", 30, "30 days"),
        ("I can join immediately", None, "notice_period", 0, "Immediate"),
        ("two months", "notice_period", "notice_period", 60, "60 days"),
        ("one month and fifteen days", "notice_period", "notice_period", 45, "45 days"),
        ("I have two and a half years of experience", None, "total_experience", 2.5, "2.5 years"),
        ("three years six months", "total_experience", "total_experience", 3.5, "3.5 years"),
        ("one year", "total_experience", "total_experience", 1.0, "1 year"),
        ("I'm a fresher", "total_experience", "total_experience", 0.0, "0 years"),
        ("my email is john dot doe at gmail dot com", None, "email", "john.doe@gmail.com", "john.doe@gmail.com"),
        ("plus nine one nine eight four one double five six seven eight nine", "phone", "phone",
         "+919841556789", "+919841556789"),
    ],
)
def test_transcripts_become_values(transcript, field_hint, field, value, display):
    result = normalise_transcript(transcript, field_hint)
    assert (result["field"], result["value"], result["display_value"]) == (field, value, display)


def test_amount_without_unit_assumes_lakhs_with_low_confidence():
    result = normalise_transcript("twelve", "expected_ctc")
    assert result["value"] == 1_200_000 and result["confidence"] == "low"
    assert "assumed lakhs" in result["notes"][0]


def test_monthly_amounts_become_yearly():
    result = normalise_transcript("forty five thousand rupees per month", "current_ctc")
    assert result["value"] == 540_000
    assert "Monthly amount converted" in result["notes"][0]


def test_ambiguous_salary_asks_which_one():
    result = normalise_transcript("salary is 8 lakhs")
    assert result["field"] is None and result["value"] == 800_000
    assert result["confidence"] == "low" and "current or expected" in result["notes"][-1]


def test_nothing_recognised():
    result = normalise_transcript("I like turtles")
    assert result["value"] is None and result["confidence"] == "none"


def test_endpoint(api, alice):
    response = api.client.post(
        "/api/voice/normalize",
        json={"transcript": "My expected salary is four point five lakhs per annum"},
        headers=api.auth(alice),
    )
    assert response.status_code == 200
    body = response.json()
    assert body["field"] == "expected_ctc" and body["value"] == 450000 and body["currency"] == "INR"
    assert isinstance(body["value"], int)  # whole rupees, not 450000.0
    assert body["unit"] == "per_year"
    assert '"value":450000,' in response.text


@pytest.mark.parametrize("payload", [{"transcript": ""}, {"transcript": "x" * 2001},
                                     {"transcript": "5", "field": "salary"}])
def test_endpoint_validation(api, alice, payload):
    assert api.client.post("/api/voice/normalize", json=payload, headers=api.auth(alice)).status_code == 422


def test_nothing_is_saved(api, alice):
    api.client.post("/api/voice/normalize", json={"transcript": "my notice period is 30 days"},
                    headers=api.auth(alice))
    assert api.client.get("/api/profile/me", headers=api.auth(alice)).json()["notice_period"] is None
