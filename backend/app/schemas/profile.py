import datetime
import uuid
from typing import Annotated

from pydantic import BeforeValidator, Field, StringConstraints, model_validator

from app.schemas.common import (
    EmploymentType,
    Money,
    OptionalEmail,
    OptionalText,
    OptionalUrl,
    BirthDate,
    RequestModel,
    ResponseModel,
    WorkMode,
)

Currency = Annotated[
    str,
    BeforeValidator(lambda value: value.strip().upper() if isinstance(value, str) else value),
    StringConstraints(pattern=r"^[A-Z]{3}$"),
]
ListItem = Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]


class ProfileUpdate(RequestModel):
    """Any subset of profile fields. Omitted fields stay unchanged; null clears one."""

    full_name: OptionalText(200) = None
    email: OptionalEmail = None
    phone: OptionalText(30) = None
    date_of_birth: BirthDate | None = None
    location: OptionalText(200) = None
    linkedin_url: OptionalUrl(500) = None
    github_url: OptionalUrl(500) = None
    portfolio_url: OptionalUrl(500) = None
    current_ctc: Money | None = Field(None, description="Annual amount in salary_currency (450000 = 4.5 LPA)")
    expected_ctc: Money | None = Field(None, description="Annual amount in salary_currency")
    salary_currency: Currency | None = Field(None, description="ISO currency code, e.g. INR")
    total_experience: float | None = Field(
        None, ge=0, le=60, description="Years; stored with one decimal place"
    )
    notice_period: int | None = Field(None, ge=0, le=365, description="Days (0 = can join immediately)")
    professional_summary: OptionalText(5000) = None

    @model_validator(mode="after")
    def _check(self):
        self.reject_nulls("salary_currency")
        return self


class ProfileOut(ResponseModel):
    id: uuid.UUID
    full_name: str | None
    email: str | None
    phone: str | None
    date_of_birth: datetime.date | None
    location: str | None
    linkedin_url: str | None
    github_url: str | None
    portfolio_url: str | None
    current_ctc: Money | None
    expected_ctc: Money | None
    salary_currency: str
    total_experience: float | None
    notice_period: int | None
    professional_summary: str | None
    created_at: datetime.datetime
    updated_at: datetime.datetime


class PreferencesUpdate(RequestModel):
    preferred_roles: list[ListItem] | None = Field(None, max_length=20)
    preferred_locations: list[ListItem] | None = Field(None, max_length=20)
    preferred_work_mode: list[WorkMode] | None = None
    preferred_salary: Money | None = Field(None, description="Annual amount in the profile's salary_currency")
    preferred_employment_type: list[EmploymentType] | None = None

    @model_validator(mode="after")
    def _check(self):
        # The list columns are NOT NULL in the database; an empty list clears them.
        names = ("preferred_roles", "preferred_locations", "preferred_work_mode", "preferred_employment_type")
        self.reject_nulls(*names)
        for name in names:
            values = getattr(self, name)
            if values:
                setattr(self, name, _unique(values))
        return self


def _unique(values: list[str]) -> list[str]:
    seen: set[str] = set()
    result = []
    for value in values:
        key = value.casefold()
        if key not in seen:
            seen.add(key)
            result.append(value)
    return result


class PreferencesOut(ResponseModel):
    preferred_roles: list[str] = []
    preferred_locations: list[str] = []
    preferred_work_mode: list[str] = []
    preferred_salary: Money | None = None
    preferred_employment_type: list[str] = []
    updated_at: datetime.datetime | None = None
