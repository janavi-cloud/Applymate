"""Shared vocabulary of profile fields and the deterministic rules that
recognise them in form fields and in application questions.

Used by autofill (`detect`, `map-fields`), question analysis and voice input.
Rules run first because they are fast, free and predictable; Gemini is only
asked when no rule matches (question analysis in Phase 3, ambiguous form
fields in Phase 11).
"""

import re
from dataclasses import dataclass
from typing import Literal

from app.utils.text import normalise

ProfileField = Literal[
    "full_name", "first_name", "last_name", "email", "phone", "date_of_birth", "location",
    "linkedin_url", "github_url", "portfolio_url", "current_ctc", "expected_ctc",
    "total_experience", "notice_period", "professional_summary", "skills", "current_company",
    "current_designation", "highest_qualification", "institution", "graduation_year", "cgpa",
    "preferred_locations", "preferred_roles", "preferred_work_mode",
]

FIELD_LABELS = {
    "full_name": "Full name", "first_name": "First name", "last_name": "Last name",
    "email": "E-mail", "phone": "Phone number", "date_of_birth": "Date of birth",
    "location": "Location", "linkedin_url": "LinkedIn profile", "github_url": "GitHub profile",
    "portfolio_url": "Portfolio / website", "current_ctc": "Current CTC",
    "expected_ctc": "Expected CTC", "total_experience": "Total experience",
    "notice_period": "Notice period", "professional_summary": "Professional summary",
    "skills": "Skills", "current_company": "Current company",
    "current_designation": "Current designation", "highest_qualification": "Highest qualification",
    "institution": "College / university", "graduation_year": "Graduation year", "cgpa": "CGPA / percentage",
    "preferred_locations": "Preferred locations", "preferred_roles": "Preferred roles",
    "preferred_work_mode": "Preferred work mode",
}

# Form-field rules, most specific first: (profile field, pattern on normalised text).
FIELD_RULES: list[tuple[str, re.Pattern]] = [
    (field, re.compile(pattern))
    for field, pattern in [
        ("expected_ctc", r"\b(expected|desired|expectation|expecting)\b.*\b(ctc|salary|compensation|package|pay)\b"
                         r"|\b(ctc|salary|compensation|package)\b.*\bexpect"),
        ("current_ctc", r"\b(current|present|existing|last drawn|latest|annual)\b.*\b(ctc|salary|compensation|package|pay)\b"
                        r"|\bcctc\b|^ctc$"),
        ("notice_period", r"\bnotice\b|\bhow soon\b.*\bjoin|\bjoining (time|period)\b|\bwhen can you (join|start)\b"),
        ("total_experience", r"\b(total|overall|relevant)\b.*\bexperience\b|\byears? of (\w+ )?experience\b"
                             r"|\bexperience\b.*\b(years?|yrs?|months?)\b|\bhow many years\b|^(total )?exp(erience)?$"
                             r"|\bwork ex\b"),
        ("first_name", r"\b(first|given) name\b|\bf ?name\b|\bforename\b"),
        ("last_name", r"\b(last|family) name\b|\bsurname\b|\bl ?name\b"),
        ("full_name", r"\bfull name\b|\b(your|candidate|applicant|legal) name\b|^name$"),
        ("email", r"\be ?mail\b"),
        ("phone", r"\b(phone|mobile|telephone|cell|whatsapp)\b|\bcontact (number|no)\b"),
        ("date_of_birth", r"\bdate of birth\b|\bdob\b|\bbirth ?date\b|\bbirthday\b"),
        ("linkedin_url", r"\blinked ?in\b"),
        ("github_url", r"\bgit ?hub\b"),
        ("portfolio_url", r"\bportfolio\b|\bpersonal (website|site|url)\b|\bwebsite\b"),
        ("preferred_locations", r"\bpreferred (job |work )?(locations?|city|cities)\b"),
        ("preferred_roles", r"\b(preferred|desired) (job )?(roles?|positions?|titles?)\b"),
        ("preferred_work_mode", r"\b(preferred )?work (mode|arrangement|model)\b|\bwork from (home|office)\b"),
        ("location", r"\bcurrent (location|city)\b|\b(city|location)\b|\bwhere (are you|do you) (based|located|live)\b"),
        ("current_company", r"\bcurrent (company|employer|organi[sz]ation)\b|\b(company|employer) name\b"),
        ("current_designation", r"\b(current )?(designation|job title)\b|\bcurrent (role|position|title)\b"),
        ("graduation_year", r"\b(graduation|passing|pass out|passed out|passout) year\b|\byear of (graduation|passing)\b"),
        ("highest_qualification", r"\b(highest )?(qualification|degree)\b|\beducation( level)?\b"),
        ("institution", r"\b(college|university|institute|institution|school)\b"),
        ("cgpa", r"\bc?gpa\b|\bpercentage\b|\bgrade\b|\bmarks\b"),
        ("skills", r"\b(key |technical |primary |core )?skills?\b|\btech(nology)? stack\b|\btechnologies\b"),
        ("professional_summary", r"\b(professional |profile |career )?summary\b"),
    ]
]

# Never filled automatically: secrets, one-time codes, consent boxes, files and
# identity documents that ApplyMate does not store.
UNSUPPORTED_INPUT_TYPES = {"password", "file", "hidden", "submit", "button", "reset", "image", "checkbox"}
UNSUPPORTED_TEXT = re.compile(
    r"\bcaptcha\b|\botp\b|\bone time pass|\bverification code\b|\bpassword\b|\bpin\b|\bcvv\b"
    r"|\bcard number\b|\bssn\b|\baadha?ar\b|\bpan (number|card|no)\b|\bpassport\b|\bbank\b|\bifsc\b"
)
QUESTION_WORDS = re.compile(
    r"\b(why|describe|explain|tell (us|me)|what (makes|motivates|interests|attracts|are your)|share|elaborate"
    r"|give an example|cover letter|about yourself|introduce yourself|how would you|how do you)\b"
)

CONFIDENCE = {"primary": 0.9, "secondary": 0.7, "nearby": 0.5}


@dataclass(frozen=True)
class FieldDescription:
    tag: str
    input_type: str | None
    label: str | None
    placeholder: str | None
    aria_label: str | None
    name: str | None
    element_id: str | None
    nearby_text: str | None


@dataclass(frozen=True)
class FieldClassification:
    profile_field: str | None
    kind: str  # profile | custom_question | unsupported | unknown
    confidence: float
    matched_rule: str | None
    normalized_text: str


def _match_field(text: str) -> str | None:
    for field, pattern in FIELD_RULES:
        if pattern.search(text):
            return field
    return None


def classify_field(field: FieldDescription) -> FieldClassification:
    primary = " ".join(normalise(t) for t in (field.label, field.aria_label, field.placeholder) if t)
    secondary = " ".join(normalise(t) for t in (field.name, field.element_id) if t)
    nearby = normalise(field.nearby_text)
    shown = primary or nearby or secondary
    input_type = (field.input_type or "").lower()
    tag = (field.tag or "").lower()

    if input_type in UNSUPPORTED_INPUT_TYPES or any(
        UNSUPPORTED_TEXT.search(text) for text in (primary, secondary, nearby) if text
    ):
        return FieldClassification(None, "unsupported", 1.0, "unsupported", shown)

    question_text = primary or nearby
    looks_like_question = bool(
        question_text
        and (QUESTION_WORDS.search(question_text) or (question_text.endswith("?") and tag == "textarea"))
    )
    if tag == "textarea" and looks_like_question:
        return FieldClassification(None, "custom_question", 0.8, "question", shown)

    if input_type == "email":
        return FieldClassification("email", "profile", 0.95, "input_type:email", shown)
    if input_type == "tel":
        return FieldClassification("phone", "profile", 0.95, "input_type:tel", shown)

    for source, text in (("primary", primary), ("secondary", secondary), ("nearby", nearby)):
        if text:
            matched = _match_field(text)
            if matched:
                return FieldClassification(matched, "profile", CONFIDENCE[source], f"{source}:{matched}", shown)

    if looks_like_question or (question_text and len(question_text) > 60):
        return FieldClassification(None, "custom_question", 0.6, "question", shown)
    return FieldClassification(None, "unknown", 0.0, None, shown)


# -- application questions ---------------------------------------------------

QuestionCategory = Literal[
    "salary_expected", "salary_current", "notice_period", "experience_years", "contact", "links",
    "personal_details", "relocation", "work_authorization", "work_mode", "education", "about_me",
    "motivation", "behavioral", "skills", "availability", "other",
]
AnswerFormat = Literal["short_text", "long_text", "number", "date", "yes_no", "choice"]

# (category, pattern, profile fields that answer it, default answer format)
QUESTION_RULES: list[tuple[str, re.Pattern, tuple[str, ...], str]] = [
    (category, re.compile(pattern), fields, answer_format)
    for category, pattern, fields, answer_format in [
        ("salary_expected", r"\b(expected|expecting|expectation|desired)\b.*\b(ctc|salary|compensation|package|pay)\b"
                            r"|\b(ctc|salary|compensation|package)\b.*\bexpect", ("expected_ctc",), "number"),
        ("salary_current", r"\b(current|present|existing|last drawn)\b.*\b(ctc|salary|compensation|package|pay)\b",
         ("current_ctc",), "number"),
        ("notice_period", r"\bnotice\b|\bimmediate joiner\b|\bhow soon\b.*\bjoin", ("notice_period",), "number"),
        ("experience_years", r"\bhow many years\b|\byears of (\w+ )?experience\b|\btotal experience\b",
         ("total_experience",), "number"),
        ("about_me", r"\btell (me|us) about yourself\b|\bintroduce yourself\b|\bdescribe yourself\b"
                     r"|\babout yourself\b", (), "long_text"),
        ("motivation", r"\bwhy (do you want|are you interested|this (company|role|job|position)|should we hire"
                       r"|are you (looking|leaving|applying|changing|switching)|do you wish)\b|\bjob change\b"
                       r"|\bleaving your (current|last|previous)\b|\breason for (change|leaving|switch|looking)"
                       r"|\bwhat (interests|attracts|motivates) you\b", (), "long_text"),
        ("behavioral", r"\btell (me|us) about a time\b|\bdescribe a (situation|time|challenge|project)\b"
                       r"|\b(biggest|greatest) (challenge|achievement|strength|weakness|accomplishment)\b"
                       r"|\bstrengths?\b|\bweakness(es)?\b|\bconflict\b|\bfailure\b", (), "long_text"),
        ("relocation", r"\breloca|\bwilling to (move|shift)\b|\bopen to moving\b",
         ("location", "preferred_locations"), "yes_no"),
        ("work_authorization", r"\bvisa\b|\bwork permit\b|\bauthori[sz]ed to work\b|\bsponsorship\b"
                               r"|\bright to work\b", (), "yes_no"),
        ("work_mode", r"\b(remote|hybrid|on ?site|work from (home|office)|wfh|wfo)\b", ("preferred_work_mode",),
         "choice"),
        ("contact", r"\be ?mail\b|\bphone\b|\bmobile\b|\bcontact number\b", ("email", "phone"), "short_text"),
        ("links", r"\blinked ?in\b|\bgit ?hub\b|\bportfolio\b|\bwebsite\b",
         ("linkedin_url", "github_url", "portfolio_url"), "short_text"),
        ("personal_details", r"\b(full )?name\b|\bdate of birth\b|\bdob\b|\bwhere (are you|do you) (based|located|live)\b"
                             r"|\bcurrent location\b", ("full_name", "date_of_birth", "location"), "short_text"),
        ("education", r"\b(degree|qualification|cgpa|gpa|graduat\w*|university|college)\b",
         ("highest_qualification", "institution", "graduation_year", "cgpa"), "short_text"),
        ("availability", r"\bstart date\b|\bavailable to (start|join)\b|\bwhen can you (start|join)\b"
                         r"|\bavailability\b|\bshifts?\b", ("notice_period",), "short_text"),
        ("skills", r"\bskills?\b|\btechnolog\w*\b|\bproficien\w*\b|\bprogramming languages?\b|\btech stack\b"
                   r"|\bexperience (with|in)\b|\bfamiliar with\b|\bknowledge of\b", ("skills",), "short_text"),
    ]
]
CATEGORY_FIELDS = {category: fields for category, _, fields, _ in QUESTION_RULES}
# Categories whose answer comes straight from saved profile data.
PROFILE_CATEGORIES = {
    "salary_expected", "salary_current", "notice_period", "experience_years", "contact", "links",
    "personal_details", "education", "skills", "work_mode", "relocation", "availability",
}
YES_NO_START = re.compile(r"^(do|does|did|are|is|have|has|can|will|would|could|were)\b")


@dataclass(frozen=True)
class QuestionClassification:
    category: str
    answer_format: str
    profile_fields: tuple[str, ...]


def classify_question(question: str) -> QuestionClassification | None:
    text = normalise(question)
    for category, pattern, fields, answer_format in QUESTION_RULES:
        if pattern.search(text):
            if YES_NO_START.search(text) and answer_format != "long_text":
                answer_format = "yes_no"
            return QuestionClassification(category, answer_format, fields)
    return None
