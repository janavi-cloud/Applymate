import datetime
import uuid

from pydantic import BaseModel


class MonthCount(BaseModel):
    month: str  # YYYY-MM
    count: int


class ApplicationStats(BaseModel):
    total: int
    submitted: int
    by_status: dict[str, int]
    by_platform: dict[str, int]
    monthly: list[MonthCount]
    interview_conversion: float  # percent of submitted applications that reached interview


class ApplicationBrief(BaseModel):
    id: uuid.UUID
    company_name: str
    job_title: str
    application_status: str
    application_date: datetime.date | None
    follow_up_date: datetime.date | None
    created_at: datetime.datetime


class ProfileCompletion(BaseModel):
    percent: int
    completed: int
    total: int
    missing: list[str]


class DashboardStats(BaseModel):
    applications: ApplicationStats
    recent_applications: list[ApplicationBrief]
    upcoming_follow_ups: list[ApplicationBrief]
    profile_completion: ProfileCompletion
