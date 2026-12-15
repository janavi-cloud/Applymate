from typing import Annotated, Literal

from pydantic import BaseModel, Field, StringConstraints

from app.schemas.common import OptionalText, RequestModel

Short = Annotated[str, StringConstraints(strip_whitespace=True, max_length=200)]


class FormField(RequestModel):
    """What the extension can see about one form field. Typed values are never sent."""

    field_id: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=100)]
    tag: Literal["input", "textarea", "select"] = "input"
    input_type: OptionalText(30) = None
    name: OptionalText(200) = None
    element_id: OptionalText(200) = None
    label: OptionalText(500) = None
    placeholder: OptionalText(500) = None
    aria_label: OptionalText(500) = None
    nearby_text: OptionalText(1000) = None
    options: list[Short] = Field(default_factory=list, max_length=100)
    required: bool = False


class DetectRequest(RequestModel):
    page_url: OptionalText(2000) = Field(None, description="Optional; not stored or logged")
    fields: list[FormField] = Field(..., min_length=1, max_length=200)


FieldKind = Literal["profile", "custom_question", "unsupported", "unknown"]


class DetectedField(BaseModel):
    field_id: str
    kind: FieldKind
    profile_field: str | None
    profile_field_label: str | None
    confidence: float
    matched_rule: str | None
    normalized_text: str


class DetectSummary(BaseModel):
    total: int
    profile: int
    custom_question: int
    unsupported: int
    unknown: int


class DetectResult(BaseModel):
    fields: list[DetectedField]
    summary: DetectSummary


MappingStatus = Literal[
    "ready", "missing_profile_value", "needs_answer", "no_matching_option", "unsupported", "unmapped"
]


class FieldMapping(BaseModel):
    field_id: str
    kind: FieldKind
    profile_field: str | None
    value: str | None  # what to put in the field (for select/radio: the option text)
    display_value: str | None
    status: MappingStatus
    note: str | None = None


class MapFieldsResult(BaseModel):
    mappings: list[FieldMapping]
    ready: int
    needs_attention: int
