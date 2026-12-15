"""Interpreting dictated values (speech-to-text happens in the browser)."""

from fastapi import APIRouter

from app.schemas.voice import VoiceNormalizeRequest, VoiceNormalizeResult
from app.services import voice_service

router = APIRouter(prefix="/voice", tags=["Voice"])


@router.post(
    "/normalize",
    response_model=VoiceNormalizeResult,
    summary="Interpret a dictated value",
    description='Example: "My expected salary is four point five lakhs per annum" -> expected_ctc '
    "450000 INR per year (4.5 LPA). Nothing is saved; the user reviews the result first.",
)
def normalize_transcript(body: VoiceNormalizeRequest):
    return voice_service.normalise_transcript(body.transcript, body.field)
