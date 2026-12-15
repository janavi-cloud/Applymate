"""Form-field detection and mapping for the Chrome extension (and tests)."""

from fastapi import APIRouter, Depends

from app.dependencies import get_repository
from app.schemas.autofill import DetectRequest, DetectResult, MapFieldsResult
from app.services import autofill_service

router = APIRouter(prefix="/autofill", tags=["Autofill"])


@router.post(
    "/detect",
    response_model=DetectResult,
    summary="Classify form fields",
    description="Send what the page shows about each field (label, placeholder, name, options...). "
    "Never send values the user has typed. Uses deterministic rules; nothing is stored.",
)
def detect_fields(body: DetectRequest):
    return autofill_service.detect(body.fields)


@router.post(
    "/map-fields",
    response_model=MapFieldsResult,
    summary="Get my values for form fields",
    description="Returns the signed-in user's saved values formatted for each field. Nothing is "
    "filled here: the client shows a preview and fills only what the user approves.",
)
def map_fields(body: DetectRequest, repo=Depends(get_repository)):
    snapshot = autofill_service.load_snapshot(repo)
    return autofill_service.map_fields(snapshot, body.fields)
