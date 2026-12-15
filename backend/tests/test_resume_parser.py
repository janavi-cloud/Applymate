"""Rule-based resume parsing (pure functions, no API)."""

import pymupdf
import pytest

from app.errors import UnsupportedMediaTypeError
from app.services import resume_parser
from app.services.resume_parser import parse_resume_text


def test_sections_are_split_by_common_headings():
    text = """JANE DOE
Objective:
Looking for backend roles.
WORK EXPERIENCE
Acme - Developer (2022 - present)
Built APIs.
Academic Projects
ApplyMate
Certifications
AWS Cloud Practitioner
Technical Skills
Python | SQL | Docker
"""
    parsed = parse_resume_text(text)
    sections = parsed["sections"]
    assert sections["summary"] == "Looking for backend roles."
    assert sections["experience"] == "Acme - Developer (2022 - present)\nBuilt APIs."
    assert sections["projects"] == "ApplyMate"
    assert sections["certifications"] == "AWS Cloud Practitioner"
    assert parsed["skills_found"] == ["Python", "SQL", "Docker"]
    assert sections["education"] is None
    assert parsed["contact"]["name_guess"] == "Jane Doe"


def test_contact_details():
    parsed = parse_resume_text("Ravi Kumar\nravi.k@mail.example.in\nPhone: 98765 43210\nwww.ravi.dev")
    contact = parsed["contact"]
    assert contact["email"] == "ravi.k@mail.example.in"
    assert contact["phone"] == "98765 43210"
    assert contact["other_urls"] == ["https://www.ravi.dev"]
    assert contact["linkedin_url"] is None


def test_year_ranges_are_not_phone_numbers():
    assert parse_resume_text("Worked 2019 - 2022 at Acme")["contact"]["phone"] is None


def test_warnings_for_missing_details():
    parsed = parse_resume_text("Short text")
    assert "No e-mail address found" in parsed["warnings"]
    assert "No skills section found" in parsed["warnings"]


def test_long_text_is_truncated_and_control_characters_removed(monkeypatch):
    monkeypatch.setattr(resume_parser, "MAX_TEXT_CHARS", 50)
    doc = pymupdf.open()
    doc.new_page().insert_text((72, 72), "A" * 80 + "\nmore")
    data = doc.tobytes()
    doc.close()
    extracted = resume_parser.extract_text(data)
    assert extracted.truncated is True and len(extracted.text) == 50
    assert "\x00" not in extracted.text


@pytest.mark.parametrize("data", [b"", b"GIF89a", b"%PDF-1.7 garbage"])
def test_non_pdfs_are_rejected(data):
    with pytest.raises(UnsupportedMediaTypeError):
        resume_parser.check_pdf(data)
