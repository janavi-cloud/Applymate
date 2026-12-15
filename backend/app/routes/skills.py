"""The signed-in user's skills."""

import uuid

from fastapi import APIRouter, Depends, Response, status

from app.dependencies import get_repository
from app.schemas.common import NOT_FOUND_RESPONSE, ErrorResponse
from app.schemas.skills import SkillCreate, SkillOut, SkillUpdate
from app.services import profile_service

router = APIRouter(prefix="/skills", tags=["Skills"])
TABLE = "skills"
DUPLICATE_RESPONSE = {409: {"model": ErrorResponse, "description": "You already have this skill"}}


@router.get("", response_model=list[SkillOut], summary="List my skills")
def list_skills(repo=Depends(get_repository)):
    return repo.list_rows(TABLE, profile_service.SKILLS_ORDER)


@router.post(
    "",
    response_model=SkillOut,
    status_code=status.HTTP_201_CREATED,
    responses=DUPLICATE_RESPONSE,
    summary="Add a skill",
)
def create_skill(body: SkillCreate, repo=Depends(get_repository)):
    return profile_service.create_skill(repo, body)


@router.put(
    "/{record_id}",
    response_model=SkillOut,
    responses={**NOT_FOUND_RESPONSE, **DUPLICATE_RESPONSE},
    summary="Update a skill",
)
def update_skill(record_id: uuid.UUID, body: SkillUpdate, repo=Depends(get_repository)):
    return profile_service.update_skill(repo, record_id, body)


@router.delete(
    "/{record_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=NOT_FOUND_RESPONSE,
    summary="Delete a skill",
)
def delete_skill(record_id: uuid.UUID, repo=Depends(get_repository)):
    profile_service.delete_record(repo, TABLE, record_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
