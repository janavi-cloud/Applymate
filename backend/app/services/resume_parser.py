"""PDF checks and rule-based resume parsing with PyMuPDF.

Phase 3 extracts what simple rules can find reliably: the text, contact
details (e-mail, phone, LinkedIn/GitHub/other links), a name guess, the raw
text of common sections (summary, education, experience, skills, projects,
certifications) and a list of skills from the skills section. Phase 6 adds
Gemini structuring, a review screen and OCR for scanned PDFs.

PyMuPDF is not thread-safe, and FastAPI runs these functions in worker
threads, so all PDF work is serialised behind one lock.
"""

import re
import threading
from dataclasses import dataclass

import pymupdf

from app.errors import UnprocessableError, UnsupportedMediaTypeError

MAX_PAGES = 30
MAX_TEXT_CHARS = 200_000  # matches the resumes.extracted_text limit
_PDF_LOCK = threading.Lock()

SECTION_HEADINGS = {
    "summary": ("summary", "professional summary", "profile", "profile summary", "career summary",
                "objective", "career objective", "about me"),
    "education": ("education", "academic background", "academics", "academic details",
                  "educational qualification", "educational qualifications", "qualifications"),
    "experience": ("experience", "work experience", "professional experience", "employment history",
                   "work history", "internships", "internship", "internship experience"),
    "skills": ("skills", "technical skills", "key skills", "core competencies", "technologies",
               "tech stack", "skills and tools", "technical proficiency"),
    "projects": ("projects", "academic projects", "personal projects", "key projects"),
    "certifications": ("certifications", "certificates", "licenses and certifications",
                       "licenses & certifications", "courses", "certifications and courses"),
}
_HEADING_LOOKUP = {heading: section for section, names in SECTION_HEADINGS.items() for heading in names}

EMAIL_RE = re.compile(r"[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Za-z]{2,}")
PHONE_RE = re.compile(r"(?<![\w/])(\+?\d[\d\s().-]{7,18}\d)(?![\w/])")
URL_RE = re.compile(r"(?i)\b((?:https?://|www\.)[^\s<>()\"']+|(?:linkedin\.com|github\.com)/[^\s<>()\"']+)")
_CONTROL_CHARS = re.compile(r"[\x00-\x08\x0b\x0c\x0e-\x1f\x7f]")


@dataclass(frozen=True)
class ExtractedText:
    text: str
    page_count: int
    truncated: bool


def _open(data: bytes):
    if not data.startswith(b"%PDF-"):
        raise UnsupportedMediaTypeError("Only PDF files are supported")
    try:
        doc = pymupdf.open(stream=data, filetype="pdf")
    except Exception:  # PyMuPDF raises several error types for broken files
        raise UnsupportedMediaTypeError("The file is not a readable PDF") from None
    if doc.needs_pass:
        doc.close()
        raise UnprocessableError("Password-protected PDFs are not supported", code="pdf_encrypted")
    if doc.page_count == 0:
        doc.close()
        raise UnprocessableError("The PDF has no pages", code="pdf_empty")
    if doc.page_count > MAX_PAGES:
        doc.close()
        raise UnprocessableError(f"Resumes can have at most {MAX_PAGES} pages", code="pdf_too_many_pages")
    return doc


def check_pdf(data: bytes) -> int:
    """Raise if `data` is not a usable PDF; return its page count."""
    with _PDF_LOCK:
        doc = _open(data)
        try:
            return doc.page_count
        finally:
            doc.close()


def extract_text(data: bytes) -> ExtractedText:
    with _PDF_LOCK:
        doc = _open(data)
        try:
            pages = [page.get_text("text", sort=True) for page in doc]
            page_count = doc.page_count
        finally:
            doc.close()
    text = _CONTROL_CHARS.sub("", "\n\n".join(pages))  # Postgres text cannot hold NUL bytes
    text = re.sub(r"[ \t]+\n", "\n", text).strip()
    truncated = len(text) > MAX_TEXT_CHARS
    return ExtractedText(text=text[:MAX_TEXT_CHARS], page_count=page_count, truncated=truncated)


# -- rule-based details -------------------------------------------------------


def _normalise_heading(line: str) -> str:
    line = re.sub(r"[^\w\s&]", " ", line.casefold())
    return re.sub(r"\s+", " ", line).strip()


def _find_phone(text: str) -> str | None:
    for match in PHONE_RE.finditer(text):
        candidate = match.group(1).strip()
        digits = re.sub(r"\D", "", candidate)
        if 10 <= len(digits) <= 15 and not re.fullmatch(r"(19|20)\d{2}\D+(19|20)\d{2}", candidate):
            return re.sub(r"\s+", " ", candidate)
    return None


def _clean_url(url: str) -> str:
    url = url.rstrip(".,;:|")
    if not url.lower().startswith("http"):
        url = "https://" + url
    return url


def _guess_name(lines: list[str]) -> str | None:
    for line in lines[:6]:
        words = line.split()
        if (
            2 <= len(words) <= 4
            and all(re.fullmatch(r"[A-Za-z][A-Za-z.'-]*", word) for word in words)
            and not re.search(r"(?i)resume|curriculum|vitae|\bcv\b", line)
            and _normalise_heading(line) not in _HEADING_LOOKUP
        ):
            return " ".join(word if not word.isupper() else word.capitalize() for word in words)
    return None


def _split_skills(section: str) -> list[str]:
    skills: list[str] = []
    seen: set[str] = set()
    for raw_line in section.splitlines():
        line = raw_line.strip(" \t•·▪●◦-*")
        if ":" in line and len(line.split(":", 1)[0]) <= 30:
            line = line.split(":", 1)[1]  # "Languages: Python, Java" -> "Python, Java"
        for part in re.split(r"[,;|•·▪●]", line):
            skill = part.strip(" \t.-*")
            key = skill.casefold()
            if 1 <= len(skill) <= 40 and len(skill.split()) <= 4 and key not in seen:
                seen.add(key)
                skills.append(skill)
            if len(skills) >= 100:
                return skills
    return skills


def parse_resume_text(text: str) -> dict:
    lines = [line.strip() for line in text.splitlines() if line.strip()]

    sections: dict[str, list[str]] = {}
    current = None
    for line in lines:
        heading = _normalise_heading(line)
        if len(line) <= 45 and heading in _HEADING_LOOKUP:
            current = _HEADING_LOOKUP[heading]
            sections.setdefault(current, [])
            continue
        if current:
            sections[current].append(line)
    section_text = {name: "\n".join(body).strip() for name, body in sections.items() if body}

    email_match = EMAIL_RE.search(text)
    urls = [_clean_url(match.group(1)) for match in URL_RE.finditer(text)]
    linkedin = next((u for u in urls if "linkedin.com/" in u.lower()), None)
    github = next((u for u in urls if "github.com/" in u.lower()), None)
    other_urls = list(dict.fromkeys(u for u in urls if u not in (linkedin, github)))[:10]

    contact = {
        "name_guess": _guess_name(lines),
        "email": email_match.group(0) if email_match else None,
        "phone": _find_phone(text),
        "linkedin_url": linkedin,
        "github_url": github,
        "other_urls": other_urls,
    }
    skills_found = _split_skills(section_text.get("skills", ""))

    warnings = []
    if not contact["email"]:
        warnings.append("No e-mail address found")
    if "skills" not in section_text:
        warnings.append("No skills section found")
    if len(text) < 300:
        warnings.append("Very little text was found; parts of the resume may be images")

    return {
        "contact": contact,
        "sections": {name: section_text.get(name) for name in SECTION_HEADINGS},
        "skills_found": skills_found,
        "warnings": warnings,
    }
