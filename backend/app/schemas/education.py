import datetime
import uuid

from pydantic import Field, model_validator

from app.schemas.common import OptionalText, RequestModel, RequiredText, ResponseModel


class EducationCreate(RequestModel):
    degree: RequiredText(200)
    institution: RequiredText(300)
    specialization: OptionalText(200) = None
    graduation_year: int | None = Field(None, ge=1950, le=2100)
    cgpa: float | None = Field(None, ge=0, le=100, description="CGPA or percentage, as the user states it")


class EducationUpdate(RequestModel):
    """Any subset of fields; degree and institution cannot be cleared."""

    degree: RequiredText(200) | None = None
    institution: RequiredText(300) | None = None
    specialization: OptionalText(200) = None
    graduation_year: int | None = Field(None, ge=1950, le=2100)
    cgpa: float | None = Field(None, ge=0, le=100)

    @model_validator(mode="after")
    def _check(self):
        self.reject_nulls("degree", "institution")
        return self


class EducationOut(ResponseModel):
    id: uuid.UUID
    degree: str
    institution: str
    specialization: str | None
    graduation_year: int | None
    cgpa: float | None
    created_at: datetime.datetime
    updated_at: datetime.datetime
