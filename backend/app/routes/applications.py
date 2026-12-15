"""The signed-in user's job applications (tracker)."""

import uuid

from fastapi import APIRouter, Depends, Query, Response, status

from app.dependencies import get_repository
from app.schemas.applications import ApplicationCreate, ApplicationList, ApplicationOut, ApplicationUpdate
from app.schemas.common import NOT_FOUND_RESPONSE, ApplicationPlatform, ApplicationStatus
from app.services import profile_service

router = APIRouter(prefix="/applications", tags=["Applications"])
TABLE = "job_applications"


@router.get("", response_model=ApplicationList, summary="List my applications (newest first)")
def list_applications(
    application_status: ApplicationStatus | None = Query(None, alias="status"),
    platform: ApplicationPlatform | None = None,
    search: str | None = Query(None, max_length=100, description="Matches company name or job title"),
    limit: int = Query(50, ge=1, le=100),
    offset: int = Query(0, ge=0, le=100_000),
    repo=Depends(get_repository),
):
    items, total = repo.list_applications(
        status=application_status, platform=platform, search=search, limit=limit, offset=offset
    )
    return {"items": items, "total": total, "limit": limit, "offset": offset}


@router.post(
    "",
    response_model=ApplicationOut,
    status_code=status.HTTP_201_CREATED,
    summary="Add an application",
    description="Statuses applied, interview, selected and rejected require `application_date`: "
    "an application counts as applied only once the user confirms when they submitted it.",
)
def create_application(body: ApplicationCreate, repo=Depends(get_repository)):
    return profile_service.create_record(repo, TABLE, body)


@router.put(
    "/{record_id}",
    response_model=ApplicationOut,
    responses=NOT_FOUND_RESPONSE,
    summary="Update an application",
)
def update_application(record_id: uuid.UUID, body: ApplicationUpdate, repo=Depends(get_repository)):
    return profile_service.update_record(repo, TABLE, record_id, body.changes())


@router.delete(
    "/{record_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=NOT_FOUND_RESPONSE,
    summary="Delete an application",
    description="Answers saved for this application are kept and unlinked.",
)
def delete_application(record_id: uuid.UUID, repo=Depends(get_repository)):
    profile_service.delete_record(repo, TABLE, record_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
