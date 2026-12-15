"""The signed-in user's work experience."""

import uuid

from fastapi import APIRouter, Depends, Response, status

from app.dependencies import get_repository
from app.schemas.common import NOT_FOUND_RESPONSE
from app.schemas.experience import ExperienceCreate, ExperienceOut, ExperienceUpdate
from app.services import profile_service

router = APIRouter(prefix="/experience", tags=["Experience"])
TABLE = "experience"


@router.get("", response_model=list[ExperienceOut], summary="List my experience (newest first)")
def list_experience(repo=Depends(get_repository)):
    return repo.list_rows(TABLE, profile_service.EXPERIENCE_ORDER)


@router.post("", response_model=ExperienceOut, status_code=status.HTTP_201_CREATED, summary="Add experience")
def create_experience(body: ExperienceCreate, repo=Depends(get_repository)):
    return profile_service.create_record(repo, TABLE, body)


@router.put(
    "/{record_id}",
    response_model=ExperienceOut,
    responses=NOT_FOUND_RESPONSE,
    summary="Update experience",
    description="Send any subset of fields. Setting `is_current` to true clears `end_date`.",
)
def update_experience(record_id: uuid.UUID, body: ExperienceUpdate, repo=Depends(get_repository)):
    return profile_service.update_experience(repo, record_id, body)


@router.delete(
    "/{record_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=NOT_FOUND_RESPONSE,
    summary="Delete experience",
)
def delete_experience(record_id: uuid.UUID, repo=Depends(get_repository)):
    profile_service.delete_record(repo, TABLE, record_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
