"""Resume upload, listing, deletion and parsing for the signed-in user.

Files go to the private Storage bucket `resumes` under `<user_id>/<random>.pdf`.
The path is generated here; the uploaded file's name is only stored as a label.
Uploads, downloads and deletes run as the user, so the Phase 2 Storage policies
apply and Supabase records the user as the file's owner.

Parsing never changes the profile: it stores the extracted text and details on
the resume row so the user can review them (Phase 6 adds the review screen).
"""

import datetime
import logging
import re
import uuid

from app.errors import (
    ConflictError,
    NotFoundError,
    PayloadTooLargeError,
    UnprocessableError,
    UnsupportedMediaTypeError,
)
from app.services import resume_parser

logger = logging.getLogger("applymate.resume")

MAX_FILE_BYTES = 5 * 1024 * 1024  # same limit as the Storage bucket
MAX_RESUMES = 10
SIGNED_URL_SECONDS = 300
TABLE = "resumes"
LIST_COLUMNS = "id,file_name,storage_path,upload_date,is_active,parsed_at:parsed_data->>parsed_at"
NEWEST_FIRST = (("upload_date", True),)


def clean_file_name(name: str | None) -> str:
    name = (name or "").replace("\\", "/").rsplit("/", 1)[-1]
    name = re.sub(r"[\x00-\x1f\x7f]", "", name)
    name = re.sub(r"\s+", " ", name).strip()
    return name[-255:] or "resume.pdf"


def _out(row: dict, urls: dict[str, str | None]) -> dict:
    parsed_at = row.get("parsed_at")
    if parsed_at is None and isinstance(row.get("parsed_data"), dict):
        parsed_at = row["parsed_data"].get("parsed_at")
    return {
        "id": row["id"],
        "file_name": row["file_name"],
        "upload_date": row["upload_date"],
        "is_active": row["is_active"],
        "parsed_at": parsed_at,
        "download_url": urls.get(row["storage_path"]),
    }


def list_resumes(repo) -> dict:
    rows = repo.list_rows(TABLE, NEWEST_FIRST, columns=LIST_COLUMNS)
    urls = repo.signed_urls([row["storage_path"] for row in rows], SIGNED_URL_SECONDS)
    active = next((row["id"] for row in rows if row["is_active"]), None)
    return {"items": [_out(row, urls) for row in rows], "active_resume_id": active}


def upload_resume(repo, file_name: str | None, data: bytes) -> dict:
    if len(data) > MAX_FILE_BYTES:
        raise PayloadTooLargeError("The resume must be 5 MB or smaller", code="file_too_large")
    if not data:
        raise UnprocessableError("The file is empty", code="file_empty")
    name = clean_file_name(file_name)
    if not name.lower().endswith(".pdf"):
        raise UnsupportedMediaTypeError("Only PDF files are supported")
    resume_parser.check_pdf(data)
    if repo.count_rows(TABLE) >= MAX_RESUMES:
        raise ConflictError(
            f"You can keep at most {MAX_RESUMES} resumes. Delete an old one first.",
            code="resume_limit_reached",
        )

    path = f"{repo.user_id}/{uuid.uuid4().hex}.pdf"
    repo.upload_file(path, data, "application/pdf")
    row = None
    try:
        row = repo.insert_row(TABLE, {"file_name": name, "storage_path": path, "is_active": False})
        repo.set_active_resume(row["id"])
    except Exception:
        # Undo, so no file is left without a row (it would block account deletion).
        if row is not None:
            try:
                repo.delete_row(TABLE, row["id"])
            except Exception:
                logger.exception("Could not remove resume row after a failed upload")
        try:
            repo.remove_file(path)
        except Exception:
            logger.exception("Could not remove uploaded file after a failed upload")
        raise
    row = repo.get_row(TABLE, row["id"])
    return _out(row, repo.signed_urls([path], SIGNED_URL_SECONDS))


def delete_resume(repo, resume_id) -> None:
    row = repo.get_row(TABLE, resume_id)
    if row is None:
        raise NotFoundError("Resume not found")
    repo.remove_file(row["storage_path"])  # file first: a row without a file is harmless
    repo.delete_row(TABLE, resume_id)
    if row["is_active"]:
        remaining = repo.list_rows(TABLE, NEWEST_FIRST, columns="id")
        if remaining:
            repo.set_active_resume(remaining[0]["id"])


def parse_resume(repo, resume_id=None) -> dict:
    if resume_id is not None:
        row = repo.get_row(TABLE, resume_id)
        if row is None:
            raise NotFoundError("Resume not found")
    else:
        active = [r for r in repo.list_rows(TABLE, NEWEST_FIRST, columns="id,is_active") if r["is_active"]]
        if not active:
            raise NotFoundError("You have no active resume. Upload one first.")
        row = repo.get_row(TABLE, active[0]["id"])

    data = repo.download_file(row["storage_path"])
    extracted = resume_parser.extract_text(data)
    if not extracted.text.strip():
        raise UnprocessableError(
            "No selectable text was found. This looks like a scanned PDF; "
            "scanned resumes are not supported yet.",
            code="no_text_layer",
        )
    details = resume_parser.parse_resume_text(extracted.text)
    parsed_at = datetime.datetime.now(datetime.timezone.utc).isoformat()
    parsed_data = {
        **details,
        "method": "pymupdf+rules",
        "page_count": extracted.page_count,
        "characters": len(extracted.text),
        "text_truncated": extracted.truncated,
        "parsed_at": parsed_at,
    }
    updated = repo.update_row(TABLE, row["id"], {"extracted_text": extracted.text, "parsed_data": parsed_data})
    if updated is None:
        raise NotFoundError("Resume not found")
    return {"resume_id": row["id"], "file_name": row["file_name"], **parsed_data}
