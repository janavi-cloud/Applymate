"""The signed-in user's profile and job preferences."""

from fastapi import APIRouter, Depends

from app.dependencies import get_repository
from app.schemas.profile import PreferencesOut, PreferencesUpdate, ProfileOut, ProfileUpdate
from app.services import profile_service

router = APIRouter(prefix="/profile", tags=["Profile"])


@router.get("/me", response_model=ProfileOut, summary="Get my profile")
def get_my_profile(repo=Depends(get_repository)):
    return profile_service.get_profile(repo)


@router.put(
    "/me",
    response_model=ProfileOut,
    summary="Update my profile",
    description="Send any subset of fields. Omitted fields stay unchanged; `null` clears a field. "
    "Money values are annual amounts in `salary_currency` (450000 INR = 4.5 LPA).",
)
def update_my_profile(body: ProfileUpdate, repo=Depends(get_repository)):
    return profile_service.update_profile(repo, body)


@router.get("/preferences", response_model=PreferencesOut, summary="Get my job preferences")
def get_my_preferences(repo=Depends(get_repository)):
    return profile_service.get_preferences(repo)


@router.put(
    "/preferences",
    response_model=PreferencesOut,
    summary="Create or update my job preferences",
    description="Send any subset of fields. An empty list clears a list field.",
)
def update_my_preferences(body: PreferencesUpdate, repo=Depends(get_repository)):
    return profile_service.update_preferences(repo, body)
