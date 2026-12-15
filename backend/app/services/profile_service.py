"""Profile, preferences, education, experience, skills and application records.

Thin rules on top of the repository: the repository already scopes everything
to the signed-in user; this module adds the behaviour the API promises
(self-healing profile, friendly duplicate errors, partial updates, 404s).
"""

from typing import Any

from app.errors import ConflictError, NotFoundError
from app.schemas.common import RequestModel

# Sort order for list endpoints: (column, descending). NULLs sort last.
EDUCATION_ORDER = (("graduation_year", True), ("created_at", True))
EXPERIENCE_ORDER = (("start_date", True), ("created_at", True))
SKILLS_ORDER = (("created_at", False),)

PREFERENCE_DEFAULTS = {
    "preferred_roles": [],
    "preferred_locations": [],
    "preferred_work_mode": [],
    "preferred_salary": None,
    "preferred_employment_type": [],
    "updated_at": None,
}


# -- profile -------------------------------------------------------------------


def get_profile(repo) -> dict:
    """The caller's profile. It is created at sign-up by a database trigger;
    if it is somehow missing, it is re-created here (as the user, under RLS)."""
    profile = repo.get_profile()
    if profile is None:
        email = repo.user.email if repo.user.email and "@" in repo.user.email else None
        profile = repo.create_profile({"email": email})
    if profile is None:
        raise NotFoundError("Profile not found")
    return profile


def update_profile(repo, body: RequestModel) -> dict:
    changes = body.changes()
    profile = get_profile(repo)
    if not changes:
        return profile
    updated = repo.update_profile(changes)
    if updated is None:
        raise NotFoundError("Profile not found")
    return updated


def get_preferences(repo) -> dict:
    return repo.get_preferences() or dict(PREFERENCE_DEFAULTS)


def update_preferences(repo, body: RequestModel) -> dict:
    changes = body.changes()
    if not changes:
        return get_preferences(repo)
    return repo.upsert_preferences(changes)


# -- rows owned through user_id (education, experience, skills, applications) --


def create_record(repo, table: str, body: RequestModel) -> dict:
    return repo.insert_row(table, body.changes())


def update_record(repo, table: str, record_id, changes: dict[str, Any]) -> dict:
    if not changes:
        record = repo.get_row(table, record_id)
    else:
        record = repo.update_row(table, record_id, changes)
    if record is None:
        raise NotFoundError("Record not found")
    return record


def delete_record(repo, table: str, record_id) -> None:
    if not repo.delete_row(table, record_id):
        raise NotFoundError("Record not found")


def update_experience(repo, record_id, body: RequestModel) -> dict:
    changes = body.changes()
    if changes.get("is_current") is True and "end_date" not in changes:
        changes["end_date"] = None  # a current job has no end date
    return update_record(repo, "experience", record_id, changes)


# -- skills: names are unique per user, ignoring case and outer spaces --------


def _skill_key(name: str) -> str:
    return name.strip().casefold()


def _ensure_unique_skill(repo, name: str, ignore_id=None) -> None:
    for skill in repo.list_rows("skills"):
        if _skill_key(skill["skill_name"]) == _skill_key(name) and str(skill["id"]) != str(ignore_id):
            raise ConflictError(f"You already have the skill '{skill['skill_name']}'")


def create_skill(repo, body: RequestModel) -> dict:
    _ensure_unique_skill(repo, body.skill_name)
    return create_record(repo, "skills", body)


def update_skill(repo, record_id, body: RequestModel) -> dict:
    changes = body.changes()
    if "skill_name" in changes:
        _ensure_unique_skill(repo, changes["skill_name"], ignore_id=record_id)
    return update_record(repo, "skills", record_id, changes)
