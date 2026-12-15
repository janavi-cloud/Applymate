"""Shared building blocks for request and response schemas.

The limits here mirror the CHECK rules in supabase/migrations, so a bad value
gets a clear 422 from the API before the database is called. The database
rules stay in place as the final safeguard.
"""

import datetime
import re
from decimal import Decimal
from typing import Annotated, Any, Literal

from pydantic import (
    AfterValidator,
    BaseModel,
    BeforeValidator,
    ConfigDict,
    Field,
    PlainSerializer,
    StringConstraints,
)

EMPLOYMENT_TYPES = ("full_time", "part_time", "internship", "contract", "freelance", "temporary")
EmploymentType = Literal["full_time", "part_time", "internship", "contract", "freelance", "temporary"]
ProficiencyLevel = Literal["beginner", "intermediate", "advanced", "expert"]
WorkMode = Literal["onsite", "remote", "hybrid"]
ApplicationPlatform = Literal[
    "linkedin", "naukri", "company_website", "ats", "job_board", "referral", "other"
]
ApplicationStatus = Literal[
    "saved", "in_progress", "applied", "interview", "selected", "rejected", "withdrawn"
]
# Statuses that mean the user has actually submitted the application.
SUBMITTED_STATUSES = ("applied", "interview", "selected", "rejected")


def _blank_to_none(value: Any) -> Any:
    if isinstance(value, str) and not value.strip():
        return None
    return value


def _not_in_future(value: datetime.date | None) -> datetime.date | None:
    if value is not None and value > datetime.date.today():
        raise ValueError("must not be in the future")
    return value


def _has_one_at(value: str | None) -> str | None:
    if value is not None and not re.fullmatch(r"[^@\s]+@[^@\s]+", value):
        raise ValueError("must be a valid e-mail address")
    return value


def RequiredText(max_length: int):  # noqa: N802 - reads like a type
    """Text that must contain at least one non-space character."""
    return Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=max_length)]


def OptionalText(max_length: int):  # noqa: N802
    """Optional text; an empty or blank string is stored as null."""
    text = Annotated[str, StringConstraints(strip_whitespace=True, max_length=max_length)]
    return Annotated[text | None, BeforeValidator(_blank_to_none)]


def OptionalUrl(max_length: int):  # noqa: N802
    """Optional http(s) URL without spaces."""
    url = Annotated[
        str,
        StringConstraints(strip_whitespace=True, max_length=max_length, pattern=r"(?i)^https?://\S+$"),
    ]
    return Annotated[url | None, BeforeValidator(_blank_to_none)]


_Email = Annotated[str, StringConstraints(strip_whitespace=True, max_length=320), AfterValidator(_has_one_at)]
OptionalEmail = Annotated[_Email | None, BeforeValidator(_blank_to_none)]

# Money: annual amount, up to 12 digits before and 2 after the decimal point.
# Returned as a JSON number.
Money = Annotated[
    Decimal,
    Field(ge=0, max_digits=14, decimal_places=2),
    PlainSerializer(float, return_type=float, when_used="json"),
]
PastDate = Annotated[datetime.date, AfterValidator(_not_in_future)]
BirthDate = Annotated[datetime.date, Field(ge=datetime.date(1900, 1, 1)), AfterValidator(_not_in_future)]


class RequestModel(BaseModel):
    """Base for request bodies: unknown fields (such as user_id) are rejected."""

    model_config = ConfigDict(extra="forbid", str_strip_whitespace=True)

    def changes(self) -> dict[str, Any]:
        """Only the fields the client actually sent, ready to store as JSON."""
        return self.model_dump(mode="json", exclude_unset=True)

    def reject_nulls(self, *names: str) -> None:
        """Required columns may be left out of an update, but not set to null."""
        for name in names:
            if name in self.model_fields_set and getattr(self, name) is None:
                raise ValueError(f"{name} cannot be empty")


class ResponseModel(BaseModel):
    """Base for responses: extra database columns are ignored."""

    model_config = ConfigDict(extra="ignore")


class ErrorResponse(BaseModel):
    detail: Any
    code: str
    request_id: str | None = None


# Shown in Swagger for every private endpoint.
PRIVATE_ERROR_RESPONSES = {
    401: {"model": ErrorResponse, "description": "Missing, invalid or expired access token"},
    403: {"model": ErrorResponse, "description": "Not a registered account (anonymous sign-in)"},
    422: {"model": ErrorResponse, "description": "Validation error"},
    503: {"model": ErrorResponse, "description": "Sign-in checks or the database are unavailable"},
}
NOT_FOUND_RESPONSE = {404: {"model": ErrorResponse, "description": "Not found (or not yours)"}}
