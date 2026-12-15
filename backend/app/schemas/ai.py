import uuid
from typing import Literal

from pydantic import BaseModel, Field

from app.schemas.common import OptionalText, RequestModel, RequiredText
from app.services.field_rules import AnswerFormat, ProfileField, QuestionCategory


class QuestionContext(RequestModel):
    question: RequiredText(2000)
    application_id: uuid.UUID | None = Field(
        None, description="Use the job details saved on one of my applications"
    )
    job_title: OptionalText(200) = None
    company_name: OptionalText(200) = None
    job_description: OptionalText(20000) = None


class AnalyzeQuestionRequest(QuestionContext):
    pass


class AnalyzeQuestionResult(BaseModel):
    category: QuestionCategory
    answer_format: AnswerFormat
    profile_fields: list[ProfileField]
    can_answer_from_profile: bool
    needs_user_input: bool
    missing_information: list[str]
    method: Literal["rules", "ai"]


class GenerateAnswerRequest(QuestionContext):
    length: Literal["short", "detailed"] = "short"
    user_notes: OptionalText(2000) = Field(
        None, description="Extra facts from the user (typed or dictated) that the answer may use"
    )


class GenerateAnswerResult(BaseModel):
    answer: str | None
    length: Literal["short", "detailed"]
    used_facts: list[str]
    missing_information: list[str]
    needs_user_input: bool
    requires_approval: bool = True
    model: str | None


# -- shapes Gemini must return (validated before use) --------------------------


class AIQuestionAnalysis(BaseModel):
    category: QuestionCategory
    answer_format: AnswerFormat
    profile_fields: list[ProfileField]


class AIAnswerDraft(BaseModel):
    answer: str | None
    used_facts: list[str]
    missing_information: list[str]
    needs_user_input: bool
