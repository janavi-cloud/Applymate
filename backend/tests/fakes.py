"""In-memory stand-ins used by the offline tests.

FakeStore / FakeRepository
    Same methods as app.database.repository.SupabaseRepository. Every
    operation is scoped to the repository's user, like Row Level Security,
    and the database rules the API relies on (unique skills, one active
    resume, date rules) raise the same errors the real translation produces.

FakeGemini
    Records every call and returns queued answers, so tests can check exactly
    what would be sent to Gemini without any network access or cost.
"""

import copy
import datetime
import uuid

from postgrest.exceptions import APIError
from pydantic import ValidationError

from app.database.errors import translate_postgrest_error
from app.errors import BadGatewayError
from app.services.token_verifier import CurrentUser

DEFAULTS = {
    "profiles": {"salary_currency": "INR"},
    "experience": {"is_current": False},
    "job_applications": {"application_status": "saved"},
    "resumes": {"is_active": False},
    "user_preferences": {
        "preferred_roles": [], "preferred_locations": [], "preferred_work_mode": [],
        "preferred_employment_type": [], "preferred_salary": None,
    },
}
NULLABLE_COLUMNS = {
    "profiles": ["full_name", "email", "phone", "date_of_birth", "location", "linkedin_url", "github_url",
                 "portfolio_url", "current_ctc", "expected_ctc", "total_experience", "notice_period",
                 "professional_summary"],
    "education": ["specialization", "graduation_year", "cgpa"],
    "experience": ["end_date", "description", "employment_type"],
    "skills": ["proficiency_level", "category"],
    "job_applications": ["job_description", "job_url", "application_platform", "application_date", "location",
                         "interview_date", "notes", "follow_up_date"],
    "resumes": ["extracted_text", "parsed_data"],
}


def _db_error(code: str, message: str):
    return translate_postgrest_error(APIError({"code": code, "message": message}))


def _now() -> str:
    return datetime.datetime.now(datetime.timezone.utc).isoformat()


class FakeStore:
    def __init__(self) -> None:
        self.tables: dict[str, dict[str, dict]] = {}
        self.files: dict[str, bytes] = {}
        self.fail_on: set[tuple[str, str]] = set()  # e.g. {("insert", "resumes")}
        self.calls: list[tuple] = []

    def add_user(self, email: str | None = None) -> CurrentUser:
        user = CurrentUser(id=uuid.uuid4(), email=email, access_token=f"token-{uuid.uuid4().hex}")
        # what the sign-up trigger does
        self._insert("profiles", {"id": str(user.id), "email": email})
        return user

    def repository_for(self, user: CurrentUser) -> "FakeRepository":
        return FakeRepository(self, user)

    def rows(self, table: str) -> dict[str, dict]:
        return self.tables.setdefault(table, {})

    def _insert(self, table: str, values: dict) -> dict:
        row = {column: None for column in NULLABLE_COLUMNS.get(table, [])}
        row.update(copy.deepcopy(DEFAULTS.get(table, {})))
        row.update({"id": str(uuid.uuid4()), "created_at": _now(), "updated_at": _now()})
        if table == "resumes":
            row.pop("created_at")
            row["upload_date"] = _now()
        row.update(values)
        self._check_rules(table, row)
        self.rows(table)[row["id"]] = row
        return copy.deepcopy(row)

    def _check_rules(self, table: str, row: dict, ignore_id: str | None = None) -> None:
        others = [r for r in self.rows(table).values() if r["id"] != (ignore_id or row["id"])]
        if table == "skills":
            key = row["skill_name"].strip().casefold()
            if any(r["user_id"] == row["user_id"] and r["skill_name"].strip().casefold() == key for r in others):
                raise _db_error("23505", 'duplicate key value violates unique constraint "skills_user_id_skill_name_key"')
        if table == "resumes" and row.get("is_active"):
            if any(r["user_id"] == row["user_id"] and r["is_active"] for r in others):
                raise _db_error("23505", 'duplicate key "resumes_one_active_per_user_idx"')
        if table == "experience":
            if row.get("end_date") and str(row["end_date"]) < str(row["start_date"]):
                raise _db_error("23514", 'violates check constraint "experience_end_after_start_check"')
            if row.get("is_current") and row.get("end_date"):
                raise _db_error("23514", 'violates check constraint "experience_current_has_no_end_check"')
        if table == "job_applications":
            if row["application_status"] in ("applied", "interview", "selected", "rejected") and not row.get(
                "application_date"
            ):
                raise _db_error("23514", 'violates check constraint "job_applications_submitted_has_date_check"')


def _sort(rows: list[dict], order) -> list[dict]:
    for column, descending in reversed(list(order)):
        present = [r for r in rows if r.get(column) is not None]
        missing = [r for r in rows if r.get(column) is None]
        present.sort(key=lambda r: str(r[column]) if not isinstance(r[column], (int, float)) else r[column],
                     reverse=descending)
        rows = present + missing  # NULLs last
    return rows


class FakeRepository:
    def __init__(self, store: FakeStore, user: CurrentUser) -> None:
        self.store = store
        self.user = user
        self.user_id = str(user.id)

    def _maybe_fail(self, action: str, table: str) -> None:
        self.store.calls.append((action, table, self.user_id))
        if (action, table) in self.store.fail_on:
            raise _db_error("XX000", "simulated failure")

    def _owned(self, table: str) -> list[dict]:
        key = "id" if table == "profiles" else "user_id"
        return [r for r in self.store.rows(table).values() if r.get(key) == self.user_id]

    # tables owned through user_id
    def list_rows(self, table, order=(), columns="*"):
        self._maybe_fail("list", table)
        rows = [copy.deepcopy(r) for r in self._owned(table)]
        if "parsed_at:" in columns:
            for row in rows:
                row["parsed_at"] = (row.get("parsed_data") or {}).get("parsed_at")
        return _sort(rows, order)

    def get_row(self, table, row_id):
        self._maybe_fail("get", table)
        row = self.store.rows(table).get(str(row_id))
        return copy.deepcopy(row) if row and row.get("user_id") == self.user_id else None

    def insert_row(self, table, values):
        self._maybe_fail("insert", table)
        values = {k: v for k, v in values.items() if k not in ("id", "user_id", "created_at", "updated_at")}
        return self.store._insert(table, {**values, "user_id": self.user_id})

    def update_row(self, table, row_id, values):
        self._maybe_fail("update", table)
        row = self.store.rows(table).get(str(row_id))
        if not row or row.get("user_id") != self.user_id:
            return None
        values = {k: v for k, v in values.items() if k not in ("id", "user_id", "created_at", "updated_at")}
        candidate = {**row, **copy.deepcopy(values), "updated_at": _now()}
        self.store._check_rules(table, candidate, ignore_id=row["id"])
        row.update(candidate)
        return copy.deepcopy(row)

    def delete_row(self, table, row_id):
        self._maybe_fail("delete", table)
        row = self.store.rows(table).get(str(row_id))
        if not row or row.get("user_id") != self.user_id:
            return False
        del self.store.rows(table)[str(row_id)]
        return True

    def count_rows(self, table, **filters):
        return sum(all(r.get(k) == v for k, v in filters.items()) for r in self._owned(table))

    # profile
    def get_profile(self):
        rows = self._owned("profiles")
        return copy.deepcopy(rows[0]) if rows else None

    def create_profile(self, values):
        if not self._owned("profiles"):
            self.store._insert("profiles", {**values, "id": self.user_id})
        return self.get_profile()

    def update_profile(self, values):
        rows = self._owned("profiles")
        if not rows:
            return None
        rows[0].update(copy.deepcopy(values), updated_at=_now())
        return copy.deepcopy(rows[0])

    # preferences
    def get_preferences(self):
        rows = self._owned("user_preferences")
        return copy.deepcopy(rows[0]) if rows else None

    def upsert_preferences(self, values):
        rows = self._owned("user_preferences")
        if rows:
            rows[0].update(copy.deepcopy(values), updated_at=_now())
            return copy.deepcopy(rows[0])
        return self.store._insert("user_preferences", {**values, "user_id": self.user_id})

    # applications
    def list_applications(self, *, status, platform, search, limit, offset):
        rows = self._owned("job_applications")
        if status:
            rows = [r for r in rows if r["application_status"] == status]
        if platform:
            rows = [r for r in rows if r.get("application_platform") == platform]
        if search:
            term = search.casefold()
            rows = [r for r in rows if term in r["company_name"].casefold() or term in r["job_title"].casefold()]
        rows = _sort([copy.deepcopy(r) for r in rows], (("created_at", True),))
        return rows[offset:offset + limit], len(rows)

    def list_all_rows(self, table, columns, order_column="created_at"):
        return _sort([copy.deepcopy(r) for r in self._owned(table)], ((order_column, True),))

    # resumes
    def set_active_resume(self, resume_id):
        for row in self._owned("resumes"):
            if row["id"] != str(resume_id):
                row["is_active"] = False
        row = self.store.rows("resumes").get(str(resume_id))
        if row and row["user_id"] == self.user_id:
            row["is_active"] = True

    # storage
    def _check(self, path):
        if not path.startswith(f"{self.user_id}/"):
            raise ValueError("Storage path is outside the caller's folder")

    def upload_file(self, path, data, content_type):
        self._check(path)
        self._maybe_fail("upload", "storage")
        self.store.files[path] = data

    def download_file(self, path):
        self._check(path)
        return self.store.files[path]

    def remove_file(self, path):
        self._check(path)
        self._maybe_fail("remove", "storage")
        self.store.files.pop(path, None)

    def signed_urls(self, paths, expires_in):
        for path in paths:
            self._check(path)
        return {p: f"https://example-project.supabase.co/storage/v1/object/sign/resumes/{p}?token=t" for p in paths}


class FakeGemini:
    model = "fake-gemini-model"

    def __init__(self) -> None:
        self.calls: list[dict] = []
        self.queue: list = []

    def respond_with(self, *items) -> None:
        self.queue.extend(items)

    def generate_json(self, *, system_instruction, prompt, schema):
        self.calls.append({"system_instruction": system_instruction, "prompt": prompt, "schema": schema})
        if not self.queue:
            raise AssertionError("FakeGemini was called but no response was queued")
        item = self.queue.pop(0)
        if isinstance(item, Exception):
            raise item
        try:
            return item if isinstance(item, schema) else schema.model_validate(item)
        except ValidationError:  # same as GeminiService for output that breaks the schema
            raise BadGatewayError("The AI returned an unusable answer. Please try again.") from None
