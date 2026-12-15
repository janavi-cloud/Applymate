import datetime
import uuid

from pydantic import BaseModel, model_validator

from app.schemas.common import (
    SUBMITTED_STATUSES,
    ApplicationPlatform,
    ApplicationStatus,
    OptionalText,
    OptionalUrl,
    RequestModel,
    RequiredText,
    ResponseModel,
)

SUBMITTED_NEEDS_DATE = (
    "Set application_date when the status is applied, interview, selected or rejected "
    "(an application counts as applied only once you confirm when you submitted it)"
)


class ApplicationCreate(RequestModel):
    company_name: RequiredText(200)
    job_title: RequiredText(200)
    job_description: OptionalText(50000) = None
    job_url: OptionalUrl(2000) = None
    application_platform: ApplicationPlatform | None = None
    application_status: ApplicationStatus = "saved"
    application_date: datetime.date | None = None
    location: OptionalText(200) = None
    interview_date: datetime.datetime | None = None
    notes: OptionalText(10000) = None
    follow_up_date: datetime.date | None = None

    @model_validator(mode="after")
    def _check(self):
        if self.application_status in SUBMITTED_STATUSES and self.application_date is None:
            raise ValueError(SUBMITTED_NEEDS_DATE)
        return self


class ApplicationUpdate(RequestModel):
    """Any subset of fields. Moving to applied/interview/selected/rejected needs an
    application_date, either already saved or sent in the same request."""

    company_name: RequiredText(200) | None = None
    job_title: RequiredText(200) | None = None
    job_description: OptionalText(50000) = None
    job_url: OptionalUrl(2000) = None
    application_platform: ApplicationPlatform | None = None
    application_status: ApplicationStatus | None = None
    application_date: datetime.date | None = None
    location: OptionalText(200) = None
    interview_date: datetime.datetime | None = None
    notes: OptionalText(10000) = None
    follow_up_date: datetime.date | None = None

    @model_validator(mode="after")
    def _check(self):
        self.reject_nulls("company_name", "job_title", "application_status")
        sent = self.model_fields_set
        if (
            "application_status" in sent
            and self.application_status in SUBMITTED_STATUSES
            and "application_date" in sent
            and self.application_date is None
        ):
            raise ValueError(SUBMITTED_NEEDS_DATE)
        return self


class ApplicationOut(ResponseModel):
    id: uuid.UUID
    company_name: str
    job_title: str
    job_description: str | None
    job_url: str | None
    application_platform: str | None
    application_status: str
    application_date: datetime.date | None
    location: str | None
    interview_date: datetime.datetime | None
    notes: str | None
    follow_up_date: datetime.date | None
    created_at: datetime.datetime
    updated_at: datetime.datetime


class ApplicationList(BaseModel):
    items: list[ApplicationOut]
    total: int
    limit: int
    offset: int
