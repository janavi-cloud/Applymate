import datetime
import uuid

from pydantic import model_validator

from app.schemas.common import OptionalText, ProficiencyLevel, RequestModel, RequiredText, ResponseModel


class SkillCreate(RequestModel):
    skill_name: RequiredText(100)
    proficiency_level: ProficiencyLevel | None = None
    category: OptionalText(50) = None


class SkillUpdate(RequestModel):
    skill_name: RequiredText(100) | None = None
    proficiency_level: ProficiencyLevel | None = None
    category: OptionalText(50) = None

    @model_validator(mode="after")
    def _check(self):
        self.reject_nulls("skill_name")
        return self


class SkillOut(ResponseModel):
    id: uuid.UUID
    skill_name: str
    proficiency_level: str | None
    category: str | None
    created_at: datetime.datetime
    updated_at: datetime.datetime
