"""Translate Supabase (PostgREST / Storage / network) errors into API errors.

Raw database messages are not sent to the client: they can mention internal
names and are not written for users. Known rules get a friendly message;
anything unexpected is logged here and answered with a generic error.
"""

import logging

import httpx
from postgrest.exceptions import APIError
from storage3.exceptions import StorageApiError

from app.errors import (
    AppError,
    AuthenticationError,
    ConflictError,
    NotFoundError,
    PermissionDeniedError,
    ServiceUnavailableError,
    UnprocessableError,
)

logger = logging.getLogger("applymate.database")

# Friendly messages for the database rules (constraint / index names from
# supabase/migrations). Field-level limits are checked earlier by Pydantic.
CONSTRAINT_MESSAGES = {
    "experience_end_after_start_check": "end_date cannot be before start_date",
    "experience_current_has_no_end_check": "A current job cannot have an end_date",
    "job_applications_submitted_has_date_check": (
        "Set application_date when the status is applied, interview, selected or rejected"
    ),
    "skills_user_id_skill_name_key": "You already have this skill",
    "resumes_one_active_per_user_idx": "Another resume was made active at the same time; try again",
    "application_answers_application_same_user_fkey": "Application not found",
}


def _friendly(exc: APIError, fallback: str) -> str:
    text = f"{exc.message or ''} {exc.details or ''}"
    for name, message in CONSTRAINT_MESSAGES.items():
        if name in text:
            return message
    return fallback


def translate_postgrest_error(exc: APIError) -> AppError:
    code = str(exc.code or "")
    if code == "23505":
        return ConflictError(_friendly(exc, "This record already exists"))
    if code == "23514":
        return UnprocessableError(_friendly(exc, "A value breaks a data rule"))
    if code == "23503":
        return NotFoundError(_friendly(exc, "A linked record was not found"))
    if code in ("22P02", "22007", "22008", "22003", "23502", "22001"):
        return UnprocessableError("A value has the wrong format or is out of range")
    if code == "42501":
        logger.error("Row Level Security refused a request; this indicates a bug (code %s)", code)
        return PermissionDeniedError("You do not have access to this record")
    if code == "PGRST116":
        return NotFoundError("Record not found")
    if code in ("PGRST301", "PGRST302", "PGRST303"):
        return AuthenticationError()
    logger.error("Unexpected database error code=%s", code)
    return AppError("The database could not complete the request", code="database_error")


def translate_storage_error(exc: StorageApiError) -> AppError:
    status = str(exc.status)
    if status == "404":
        return NotFoundError("File not found")
    if status in ("401", "403"):
        return PermissionDeniedError("You do not have access to this file")
    if status == "409":
        return ConflictError("A file with this name already exists")
    if status == "413":
        return UnprocessableError("The file is larger than the storage limit (5 MB)")
    if status == "400" and "mime" in str(exc.message).lower():
        return UnprocessableError("Only PDF files can be stored")
    logger.error("Unexpected storage error status=%s code=%s", status, exc.code)
    return AppError("File storage could not complete the request", code="storage_error")


def translate_transport_error(exc: httpx.HTTPError) -> AppError:
    logger.warning("Supabase request failed: %s", type(exc).__name__)
    if isinstance(exc, httpx.TimeoutException):
        return ServiceUnavailableError("The database took too long to respond. Please try again.")
    return ServiceUnavailableError("The database is temporarily unavailable. Please try again.")
