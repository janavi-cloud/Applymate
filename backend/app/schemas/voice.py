from typing import Annotated, Literal

from pydantic import BaseModel, StringConstraints

from app.schemas.common import RequestModel

VoiceField = Literal["expected_ctc", "current_ctc", "notice_period", "total_experience", "email", "phone"]


class VoiceNormalizeRequest(RequestModel):
    transcript: Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=2000)]
    field: VoiceField | None = None  # which profile field is being dictated, if known


class VoiceNormalizeResult(BaseModel):
    cleaned_text: str
    field: VoiceField | None
    value: float | int | str | None
    unit: Literal["per_year", "days", "years"] | None
    currency: str | None
    display_value: str | None
    confidence: Literal["high", "low", "none"]
    notes: list[str]
