"""All database and file-storage access for ONE signed-in user.

A repository is created per request for the verified caller (see
`app/dependencies.py`). Every method is scoped to that user twice:

  1. in code: inserts set `user_id` to the caller; reads, updates and deletes
     filter on `user_id` as well as `id`;
  2. in the database: the client sends the caller's own token, so Postgres Row
     Level Security only ever shows or changes the caller's rows.

Routes and services only talk to this class (tests swap it for an in-memory
fake with the same methods, see `tests/fakes.py`).
"""

import re
from collections.abc import Callable, Sequence
from typing import Any

import httpx
from postgrest.exceptions import APIError
from postgrest.types import CountMethod
from storage3.exceptions import StorageApiError
from supabase import Client

from app.database.errors import (
    translate_postgrest_error,
    translate_storage_error,
    translate_transport_error,
)
from app.services.token_verifier import CurrentUser

RESUME_BUCKET = "resumes"
PAGE_SIZE = 1000
# Columns a caller may never set or change through the API.
PROTECTED_COLUMNS = {"id", "user_id", "created_at", "updated_at"}

# (column, descending) pairs; NULLs always sort last.
OrderBy = Sequence[tuple[str, bool]]


def clean_search_term(term: str) -> str:
    """Keep letters, digits, spaces and a few safe symbols for an ilike filter."""
    cleaned = re.sub(r"[^\w\s.&+#'-]", " ", term)
    return re.sub(r"\s+", " ", cleaned).strip()[:100]


class SupabaseRepository:
    def __init__(self, client: Client, user: CurrentUser) -> None:
        self._client = client
        self.user = user
        self.user_id = str(user.id)

    # -- helpers ---------------------------------------------------------------

    def _run(self, query):
        try:
            return query.execute()
        except APIError as exc:
            raise translate_postgrest_error(exc) from None
        except httpx.HTTPError as exc:
            raise translate_transport_error(exc) from None

    def _storage(self, action: Callable[[], Any]) -> Any:
        try:
            return action()
        except StorageApiError as exc:
            raise translate_storage_error(exc) from None
        except httpx.HTTPError as exc:
            raise translate_transport_error(exc) from None

    def _table(self, name: str):
        return self._client.table(name)

    @staticmethod
    def _writable(values: dict[str, Any]) -> dict[str, Any]:
        return {key: value for key, value in values.items() if key not in PROTECTED_COLUMNS}

    # -- tables owned through user_id ----------------------------------------

    def list_rows(self, table: str, order: OrderBy = (), columns: str = "*") -> list[dict]:
        query = self._table(table).select(columns).eq("user_id", self.user_id)
        for column, descending in order:
            query = query.order(column, desc=descending, nullsfirst=False)
        return self._run(query).data

    def get_row(self, table: str, row_id) -> dict | None:
        query = (
            self._table(table).select("*").eq("id", str(row_id)).eq("user_id", self.user_id).limit(1)
        )
        rows = self._run(query).data
        return rows[0] if rows else None

    def insert_row(self, table: str, values: dict[str, Any]) -> dict:
        row = {**self._writable(values), "user_id": self.user_id}
        return self._run(self._table(table).insert(row)).data[0]

    def update_row(self, table: str, row_id, values: dict[str, Any]) -> dict | None:
        query = (
            self._table(table)
            .update(self._writable(values))
            .eq("id", str(row_id))
            .eq("user_id", self.user_id)
        )
        rows = self._run(query).data
        return rows[0] if rows else None

    def delete_row(self, table: str, row_id) -> bool:
        query = self._table(table).delete().eq("id", str(row_id)).eq("user_id", self.user_id)
        return bool(self._run(query).data)

    def count_rows(self, table: str, **filters: Any) -> int:
        query = (
            self._table(table)
            .select("id", count=CountMethod.exact, head=True)
            .eq("user_id", self.user_id)
        )
        for column, value in filters.items():
            query = query.eq(column, value)
        return self._run(query).count or 0

    # -- profile (one row, keyed by id = user id) -----------------------------

    def get_profile(self) -> dict | None:
        query = self._table("profiles").select("*").eq("id", self.user_id).limit(1)
        rows = self._run(query).data
        return rows[0] if rows else None

    def create_profile(self, values: dict[str, Any]) -> dict | None:
        """Insert the caller's profile if it is missing (normally the sign-up trigger does)."""
        row = {**self._writable(values), "id": self.user_id}
        self._run(self._table("profiles").upsert(row, on_conflict="id", ignore_duplicates=True))
        return self.get_profile()

    def update_profile(self, values: dict[str, Any]) -> dict | None:
        query = self._table("profiles").update(self._writable(values)).eq("id", self.user_id)
        rows = self._run(query).data
        return rows[0] if rows else None

    # -- preferences (at most one row per user) -------------------------------

    def get_preferences(self) -> dict | None:
        query = self._table("user_preferences").select("*").eq("user_id", self.user_id).limit(1)
        rows = self._run(query).data
        return rows[0] if rows else None

    def upsert_preferences(self, values: dict[str, Any]) -> dict:
        row = {**self._writable(values), "user_id": self.user_id}
        query = self._table("user_preferences").upsert(row, on_conflict="user_id")
        return self._run(query).data[0]

    # -- job applications -----------------------------------------------------

    def list_applications(
        self,
        *,
        status: str | None,
        platform: str | None,
        search: str | None,
        limit: int,
        offset: int,
    ) -> tuple[list[dict], int]:
        query = (
            self._table("job_applications")
            .select("*", count=CountMethod.exact)
            .eq("user_id", self.user_id)
        )
        if status:
            query = query.eq("application_status", status)
        if platform:
            query = query.eq("application_platform", platform)
        term = clean_search_term(search or "")
        if term:
            pattern = f"%{term}%"
            query = query.or_(f'company_name.ilike."{pattern}",job_title.ilike."{pattern}"')
        query = query.order("created_at", desc=True).order("id").range(offset, offset + limit - 1)
        response = self._run(query)
        return response.data, response.count or 0

    def list_all_rows(self, table: str, columns: str, order_column: str = "created_at") -> list[dict]:
        """Every row the caller owns in `table`, fetched page by page."""
        rows: list[dict] = []
        total = None
        while total is None or len(rows) < total:
            query = (
                self._table(table)
                .select(columns, count=CountMethod.exact)
                .eq("user_id", self.user_id)
                .order(order_column, desc=True)
                .order("id")
                .range(len(rows), len(rows) + PAGE_SIZE - 1)
            )
            response = self._run(query)
            total = response.count or 0
            if not response.data:
                break
            rows.extend(response.data)
        return rows

    # -- resumes ----------------------------------------------------------------

    def set_active_resume(self, resume_id) -> None:
        """Make one resume active and every other resume of the caller inactive."""
        table = self._table("resumes")
        self._run(
            table.update({"is_active": False})
            .eq("user_id", self.user_id)
            .eq("is_active", True)
            .neq("id", str(resume_id))
        )
        self._run(
            self._table("resumes")
            .update({"is_active": True})
            .eq("id", str(resume_id))
            .eq("user_id", self.user_id)
        )

    # -- storage (bucket "resumes", folder named after the user id) ----------

    def _bucket(self):
        return self._client.storage.from_(RESUME_BUCKET)

    def _check_own_path(self, path: str) -> None:
        if not path.startswith(f"{self.user_id}/"):
            raise ValueError("Storage path is outside the caller's folder")

    def upload_file(self, path: str, data: bytes, content_type: str) -> None:
        self._check_own_path(path)
        self._storage(
            lambda: self._bucket().upload(
                path, data, {"content-type": content_type, "upsert": "false"}
            )
        )

    def download_file(self, path: str) -> bytes:
        self._check_own_path(path)
        return self._storage(lambda: self._bucket().download(path))

    def remove_file(self, path: str) -> None:
        """Delete a file. A file that is already gone counts as removed."""
        self._check_own_path(path)
        self._storage(lambda: self._bucket().remove([path]))

    def signed_urls(self, paths: list[str], expires_in: int) -> dict[str, str | None]:
        if not paths:
            return {}
        for path in paths:
            self._check_own_path(path)
        items = self._storage(lambda: self._bucket().create_signed_urls(paths, expires_in))
        return {item["path"]: item.get("signedURL") for item in items if not item.get("error")}
