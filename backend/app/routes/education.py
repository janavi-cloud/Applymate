"""The signed-in user's education entries."""

import uuid

from fastapi import APIRouter, Depends, Response, status

from app.dependencies import get_repository
from app.schemas.common import NOT_FOUND_RESPONSE
from app.schemas.education import EducationCreate, EducationOut, EducationUpdate
from app.services import profile_service

router = APIRouter(prefix="/education", tags=["Education"])
TABLE = "education"


@router.get("", response_model=list[EducationOut], summary="List my education (latest first)")
def list_education(repo=Depends(get_repository)):
    return repo.list_rows(TABLE, profile_service.EDUCATION_ORDER)


@router.post("", response_model=EducationOut, status_code=status.HTTP_201_CREATED, summary="Add education")
def create_education(body: EducationCreate, repo=Depends(get_repository)):
    return profile_service.create_record(repo, TABLE, body)


@router.put("/{record_id}", response_model=EducationOut, responses=NOT_FOUND_RESPONSE, summary="Update education")
def update_education(record_id: uuid.UUID, body: EducationUpdate, repo=Depends(get_repository)):
    return profile_service.update_record(repo, TABLE, record_id, body.changes())


@router.delete(
    "/{record_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=NOT_FOUND_RESPONSE,
    summary="Delete education",
)
def delete_education(record_id: uuid.UUID, repo=Depends(get_repository)):
    profile_service.delete_record(repo, TABLE, record_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
