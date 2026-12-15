import datetime
import uuid

from pydantic import model_validator

from app.schemas.common import EmploymentType, OptionalText, RequestModel, RequiredText, ResponseModel


def _check_dates(start, end, is_current) -> None:
    if start is not None and end is not None and end < start:
        raise ValueError("end_date cannot be before start_date")
    if is_current and end is not None:
        raise ValueError("A current job cannot have an end_date")


class ExperienceCreate(RequestModel):
    company_name: RequiredText(200)
    designation: RequiredText(200)
    start_date: datetime.date
    end_date: datetime.date | None = None
    is_current: bool = False
    employment_type: EmploymentType | None = None
    description: OptionalText(5000) = None

    @model_validator(mode="after")
    def _check(self):
        _check_dates(self.start_date, self.end_date, self.is_current)
        return self


class ExperienceUpdate(RequestModel):
    """Any subset of fields. Marking a job as current clears its end_date
    unless an end_date is sent in the same request (which is an error)."""

    company_name: RequiredText(200) | None = None
    designation: RequiredText(200) | None = None
    start_date: datetime.date | None = None
    end_date: datetime.date | None = None
    is_current: bool | None = None
    employment_type: EmploymentType | None = None
    description: OptionalText(5000) = None

    @model_validator(mode="after")
    def _check(self):
        self.reject_nulls("company_name", "designation", "start_date", "is_current")
        _check_dates(self.start_date, self.end_date, self.is_current)
        return self


class ExperienceOut(ResponseModel):
    id: uuid.UUID
    company_name: str
    designation: str
    start_date: datetime.date
    end_date: datetime.date | None
    is_current: bool
    employment_type: str | None
    description: str | None
    created_at: datetime.datetime
    updated_at: datetime.datetime
