"""Form-field detection and mapping to the signed-in user's saved data.

`detect` classifies field descriptions with the deterministic rules in
`field_rules`. `map_fields` returns, for each field, the user's own value
formatted for that field (e.g. CTC in LPA when the label says LPA, notice
period in months when it asks for months, the matching dropdown option).

Nothing is filled here: the extension shows the mapping as a preview and fills
only what the user approves (Phase 11). Custom questions are flagged
`needs_answer` so the client can ask for an AI draft or voice/manual input.
"""

import datetime
import math
import re
from dataclasses import dataclass

from app.services import field_rules, profile_service
from app.services.field_rules import FIELD_LABELS, FieldDescription
from app.utils.text import describe_salary, format_number, normalise

MONEY_FIELDS = {"current_ctc", "expected_ctc"}
LIST_FIELDS = {"skills", "preferred_locations", "preferred_roles", "preferred_work_mode"}


@dataclass
class ProfileSnapshot:
    profile: dict
    experience: list[dict]  # newest first
    education: list[dict]  # latest first
    skills: list[dict]
    preferences: dict | None


def load_snapshot(repo) -> ProfileSnapshot:
    return ProfileSnapshot(
        profile=profile_service.get_profile(repo),
        experience=repo.list_rows("experience", profile_service.EXPERIENCE_ORDER),
        education=repo.list_rows("education", profile_service.EDUCATION_ORDER),
        skills=repo.list_rows("skills", profile_service.SKILLS_ORDER),
        preferences=repo.get_preferences(),
    )


def _describe(field) -> FieldDescription:
    return FieldDescription(
        tag=field.tag, input_type=field.input_type, label=field.label, placeholder=field.placeholder,
        aria_label=field.aria_label, name=field.name, element_id=field.element_id, nearby_text=field.nearby_text,
    )


def detect(fields) -> dict:
    results = []
    counts = {"profile": 0, "custom_question": 0, "unsupported": 0, "unknown": 0}
    for field in fields:
        c = field_rules.classify_field(_describe(field))
        counts[c.kind] += 1
        results.append({
            "field_id": field.field_id,
            "kind": c.kind,
            "profile_field": c.profile_field,
            "profile_field_label": FIELD_LABELS.get(c.profile_field) if c.profile_field else None,
            "confidence": c.confidence,
            "matched_rule": c.matched_rule,
            "normalized_text": c.normalized_text,
        })
    return {"fields": results, "summary": {"total": len(results), **counts}}


# -- raw values from the snapshot ---------------------------------------------


def raw_value(snapshot: ProfileSnapshot, field: str):
    profile = snapshot.profile
    current_job = next((e for e in snapshot.experience if e.get("is_current")), None)
    latest_job = current_job or (snapshot.experience[0] if snapshot.experience else None)
    latest_education = snapshot.education[0] if snapshot.education else None
    preferences = snapshot.preferences or {}
    name_parts = (profile.get("full_name") or "").split()

    if field == "first_name":
        return name_parts[0] if name_parts else None
    if field == "last_name":
        return " ".join(name_parts[1:]) if len(name_parts) > 1 else None
    if field == "skills":
        return [s["skill_name"] for s in snapshot.skills] or None
    if field in ("preferred_locations", "preferred_roles", "preferred_work_mode"):
        return preferences.get(field) or None
    if field == "current_company":
        return latest_job.get("company_name") if latest_job else None
    if field == "current_designation":
        return latest_job.get("designation") if latest_job else None
    if field == "highest_qualification":
        if not latest_education:
            return None
        spec = latest_education.get("specialization")
        return f"{latest_education['degree']} ({spec})" if spec else latest_education["degree"]
    if field in ("institution", "graduation_year", "cgpa"):
        return latest_education.get(field) if latest_education else None
    value = profile.get(field)
    if isinstance(value, str) and not value.strip():
        return None
    return value


# -- formatting ---------------------------------------------------------------


def _field_text(field) -> str:
    return " ".join(
        normalise(t) for t in (field.label, field.aria_label, field.placeholder, field.name, field.element_id) if t
    )


def _format(field_key: str, raw, field, currency: str) -> tuple[str, str]:
    """(value to enter, human-readable value)."""
    text = _field_text(field)
    input_type = (field.input_type or "").lower()

    if field_key in MONEY_FIELDS:
        amount = float(raw)
        readable = describe_salary(amount, currency)
        if re.search(r"\b(lpa|lakhs?|lacs?|lac)\b", text):
            return format_number(amount / 100_000), readable
        if re.search(r"\b(per month|monthly|month|pm)\b", text):
            return format_number(amount / 12, 0), readable
        return format_number(amount), readable

    if field_key == "notice_period":
        days = int(raw)
        readable = "Immediate" if days == 0 else f"{days} days"
        if re.search(r"\bmonths?\b", text):
            return format_number(days / 30, 1), readable
        if re.search(r"\bweeks?\b", text):
            return format_number(days / 7, 1), readable
        if input_type == "number" or re.search(r"\bdays?\b", text):
            return str(days), readable
        return readable, readable

    if field_key == "total_experience":
        years = float(raw)
        readable = f"{format_number(years, 1)} year{'s' if years != 1 else ''}"
        if re.search(r"\bmonths?\b", text) and not re.search(r"\b(years?|yrs?)\b", text):
            return str(round(years * 12)), readable
        return format_number(years, 1), readable

    if field_key == "date_of_birth":
        day = datetime.date.fromisoformat(str(raw))
        placeholder = (field.placeholder or "").lower()
        if input_type == "date":
            value = day.isoformat()
        elif "mm/dd" in placeholder:
            value = day.strftime("%m/%d/%Y")
        elif "yyyy-mm-dd" in placeholder:
            value = day.isoformat()
        else:
            value = day.strftime("%d/%m/%Y")
        return value, day.strftime("%d %b %Y")

    if field_key in LIST_FIELDS:
        joined = ", ".join(str(item) for item in raw)
        return joined, joined

    if isinstance(raw, float):
        return format_number(raw), format_number(raw)
    return str(raw), str(raw)


# -- dropdown / radio options -------------------------------------------------

_UNIT_WORDS = {
    "notice_period": {"day": 1, "days": 1, "week": 7, "weeks": 7, "month": 30, "months": 30},
    "total_experience": {"year": 1, "years": 1, "yr": 1, "yrs": 1, "month": 1 / 12, "months": 1 / 12},
}


def _option_range(option: str, field_key: str) -> tuple[float, float] | None:
    """Turn an option like "15-30 days", "5+ years", "Immediate" or "3-5 LPA" into a
    range in the field's unit (days / years / annual amount)."""
    text = normalise(option)
    if field_key == "notice_period" and re.search(r"\b(immediate(ly)?|no notice|serving)\b", text):
        return (0, 0)
    if field_key == "total_experience" and re.search(r"\b(fresher|no experience)\b", text):
        return (0, 0)
    # Numbers come from the raw text: normalise() would split "4.5" into "4 5".
    numbers = [float(n) for n in re.findall(r"\d+(?:\.\d+)?", option.replace(",", ""))]
    if not numbers:
        return None
    if field_key in MONEY_FIELDS:
        factor = 100_000 if re.search(r"\b(lpa|lakhs?|lacs?|lac|l)\b", text) or max(numbers) < 1000 else 1
    else:
        factor = 1
        for word, unit in _UNIT_WORDS[field_key].items():
            if re.search(rf"\b{word}\b", text):
                factor = unit
                break
    values = [n * factor for n in numbers]
    if re.search(r"\+|\b(more|above|over|greater|plus)\b", text):
        return (values[0], math.inf)
    if re.search(r"\b(less|below|under|upto|up to|within)\b", text):
        return (0, values[-1])
    if len(values) >= 2:
        return (min(values[:2]), max(values[:2]))
    return (values[0], values[0])


def _match_option(field_key: str, raw, options: list[str]) -> str | None:
    if field_key in ("notice_period", "total_experience") or field_key in MONEY_FIELDS:
        target = float(raw)
        for option in options:
            span = _option_range(option, field_key)
            if span and span[0] - 1e-9 <= target <= span[1] + 1e-9:
                return option
        return None
    wanted = [normalise(str(item)) for item in (raw if isinstance(raw, list) else [raw])]
    normalised = [(option, normalise(option)) for option in options]
    for want in wanted:
        for option, norm in normalised:
            if norm and norm == want:
                return option
    for want in wanted:
        for option, norm in normalised:
            if len(norm) >= 2 and len(want) >= 2 and (want in norm or norm in want):
                return option
    return None


def map_fields(snapshot: ProfileSnapshot, fields) -> dict:
    currency = snapshot.profile.get("salary_currency") or "INR"
    mappings = []
    for field in fields:
        c = field_rules.classify_field(_describe(field))
        item = {"field_id": field.field_id, "kind": c.kind, "profile_field": c.profile_field,
                "value": None, "display_value": None, "note": None}
        if c.kind == "unsupported":
            item.update(status="unsupported", note="Fill this field yourself")
        elif c.kind == "custom_question":
            item.update(status="needs_answer", note="Write, dictate or generate an answer, then approve it")
        elif c.kind == "unknown":
            item.update(status="unmapped", note="No matching profile field")
        else:
            raw = raw_value(snapshot, c.profile_field)
            if raw is None or raw == []:
                item.update(status="missing_profile_value",
                            note=f"Add your {FIELD_LABELS[c.profile_field].lower()} to your profile")
            else:
                value, readable = _format(c.profile_field, raw, field, currency)
                if field.options:
                    choice = _match_option(c.profile_field, raw, field.options)
                    if choice is None:
                        item.update(status="no_matching_option", display_value=readable,
                                    note="None of the options matches your saved value; choose one yourself")
                    else:
                        item.update(status="ready", value=choice, display_value=readable)
                else:
                    item.update(status="ready", value=value, display_value=readable)
        mappings.append(item)
    ready = sum(1 for m in mappings if m["status"] == "ready")
    return {"mappings": mappings, "ready": ready, "needs_attention": len(mappings) - ready}
