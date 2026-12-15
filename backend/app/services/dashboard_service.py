"""Dashboard numbers and profile completion for the signed-in user.

Definitions (also in docs/API_DOCUMENTATION.md):
  * submitted   = applications with status applied, interview, selected or rejected
  * interview_conversion = (interview + selected) / submitted, as a percentage
  * monthly     = submitted applications per month (by application_date), last 6 months
  * profile completion = share of the 15 checklist items below that are done
"""

import datetime
from collections import Counter

from app.schemas.common import SUBMITTED_STATUSES
from app.services import profile_service

ALL_STATUSES = ("saved", "in_progress", "applied", "interview", "selected", "rejected", "withdrawn")
ALL_PLATFORMS = ("linkedin", "naukri", "company_website", "ats", "job_board", "referral", "other")
CLOSED_STATUSES = ("selected", "rejected", "withdrawn")
STATS_COLUMNS = (
    "id,company_name,job_title,application_status,application_platform,"
    "application_date,follow_up_date,created_at"
)

# Profile fields counted by the completion checklist: (column, label).
PROFILE_CHECKLIST = (
    ("full_name", "Full name"),
    ("email", "E-mail"),
    ("phone", "Phone number"),
    ("location", "Location"),
    ("professional_summary", "Professional summary"),
    ("total_experience", "Total experience"),
    ("current_ctc", "Current CTC"),
    ("expected_ctc", "Expected CTC"),
    ("notice_period", "Notice period"),
    ("linkedin_url", "LinkedIn profile"),
)


def _filled(value) -> bool:
    if value is None:
        return False
    if isinstance(value, str):
        return bool(value.strip())
    return True


def profile_completion(repo, profile: dict | None = None) -> dict:
    profile = profile if profile is not None else profile_service.get_profile(repo)
    missing = [label for column, label in PROFILE_CHECKLIST if not _filled(profile.get(column))]

    if repo.count_rows("education") == 0:
        missing.append("At least one education entry")
    is_fresher = profile.get("total_experience") is not None and float(profile["total_experience"]) == 0
    if repo.count_rows("experience") == 0 and not is_fresher:
        missing.append("At least one work experience entry (or total experience 0 for freshers)")
    if repo.count_rows("skills") == 0:
        missing.append("At least one skill")
    preferences = repo.get_preferences()
    if not preferences or not preferences.get("preferred_roles"):
        missing.append("Preferred roles")
    if repo.count_rows("resumes", is_active=True) == 0:
        missing.append("An uploaded resume")

    total = len(PROFILE_CHECKLIST) + 5
    done = total - len(missing)
    return {"percent": round(done * 100 / total), "completed": done, "total": total, "missing": missing}


def _month_keys(today: datetime.date, count: int) -> list[str]:
    keys = []
    year, month = today.year, today.month
    for _ in range(count):
        keys.append(f"{year:04d}-{month:02d}")
        month -= 1
        if month == 0:
            year, month = year - 1, 12
    return list(reversed(keys))


def dashboard_stats(repo, today: datetime.date | None = None) -> dict:
    today = today or datetime.date.today()
    rows = repo.list_all_rows("job_applications", STATS_COLUMNS)  # newest first

    by_status = {status: 0 for status in ALL_STATUSES}
    by_platform = {platform: 0 for platform in ALL_PLATFORMS}
    by_platform["unspecified"] = 0
    months = _month_keys(today, 6)
    monthly = dict.fromkeys(months, 0)

    for row in rows:
        by_status[row["application_status"]] = by_status.get(row["application_status"], 0) + 1
        platform = row.get("application_platform") or "unspecified"
        by_platform[platform] = by_platform.get(platform, 0) + 1
        applied_on = row.get("application_date")
        if row["application_status"] in SUBMITTED_STATUSES and applied_on:
            key = str(applied_on)[:7]
            if key in monthly:
                monthly[key] += 1

    submitted = sum(by_status[s] for s in SUBMITTED_STATUSES)
    interviewed = by_status["interview"] + by_status["selected"]
    conversion = round(interviewed * 100 / submitted, 1) if submitted else 0.0

    def brief(row: dict) -> dict:
        keys = ("id", "company_name", "job_title", "application_status", "application_date",
                "follow_up_date", "created_at")
        return {key: row.get(key) for key in keys}

    upcoming = sorted(
        (
            row
            for row in rows
            if row.get("follow_up_date")
            and str(row["follow_up_date"]) >= today.isoformat()
            and row["application_status"] not in CLOSED_STATUSES
        ),
        key=lambda row: str(row["follow_up_date"]),
    )

    return {
        "applications": {
            "total": len(rows),
            "submitted": submitted,
            "by_status": by_status,
            "by_platform": by_platform,
            "monthly": [{"month": key, "count": monthly[key]} for key in months],
            "interview_conversion": conversion,
        },
        "recent_applications": [brief(row) for row in rows[:5]],
        "upcoming_follow_ups": [brief(row) for row in upcoming[:5]],
        "profile_completion": profile_completion(repo),
    }
