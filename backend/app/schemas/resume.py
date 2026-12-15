import datetime
import uuid

from pydantic import BaseModel

from app.schemas.common import RequestModel


class ResumeOut(BaseModel):
    id: uuid.UUID
    file_name: str
    upload_date: datetime.datetime
    is_active: bool
    parsed_at: datetime.datetime | None
    download_url: str | None  # signed link, valid for 5 minutes


class ResumeList(BaseModel):
    items: list[ResumeOut]
    active_resume_id: uuid.UUID | None


class ParseRequest(RequestModel):
    resume_id: uuid.UUID | None = None  # default: the active resume


class ContactDetails(BaseModel):
    name_guess: str | None
    email: str | None
    phone: str | None
    linkedin_url: str | None
    github_url: str | None
    other_urls: list[str]


class ResumeSections(BaseModel):
    summary: str | None
    education: str | None
    experience: str | None
    skills: str | None
    projects: str | None
    certifications: str | None


class ParseResult(BaseModel):
    resume_id: uuid.UUID
    file_name: str
    page_count: int
    characters: int
    text_truncated: bool
    contact: ContactDetails
    sections: ResumeSections
    skills_found: list[str]
    warnings: list[str]
    method: str
    parsed_at: datetime.datetime
