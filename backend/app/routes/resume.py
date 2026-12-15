"""The signed-in user's resumes (PDF files in Supabase Storage)."""

import uuid

from fastapi import APIRouter, Depends, File, Response, UploadFile, status

from app.dependencies import get_repository, parse_rate_limit
from app.schemas.common import NOT_FOUND_RESPONSE, ErrorResponse
from app.schemas.resume import ParseRequest, ParseResult, ResumeList, ResumeOut
from app.services import resume_service

router = APIRouter(prefix="/resume", tags=["Resume"])


@router.post(
    "/upload",
    response_model=ResumeOut,
    status_code=status.HTTP_201_CREATED,
    summary="Upload a resume (PDF, max 5 MB)",
    description="Send the file as multipart form field `file`. The new resume becomes the active one.",
    responses={
        409: {"model": ErrorResponse, "description": "Resume limit (10) reached"},
        413: {"model": ErrorResponse, "description": "File larger than 5 MB"},
        415: {"model": ErrorResponse, "description": "Not a PDF"},
    },
)
def upload_resume(file: UploadFile = File(...), repo=Depends(get_repository)):
    data = file.file.read(resume_service.MAX_FILE_BYTES + 1)
    return resume_service.upload_resume(repo, file.filename, data)


@router.get("", response_model=ResumeList, summary="List my resumes (newest first)")
def list_resumes(repo=Depends(get_repository)):
    return resume_service.list_resumes(repo)


@router.post(
    "/parse",
    response_model=ParseResult,
    summary="Extract text and details from a resume",
    description="Parses the given resume (default: the active one) and saves the result on the "
    "resume. It never changes the profile; the user reviews the result first.",
    responses={
        **NOT_FOUND_RESPONSE,
        422: {"model": ErrorResponse, "description": "Validation error, or a scanned PDF with no text layer"},
        429: {"model": ErrorResponse, "description": "Too many parse requests (10 per minute)"},
    },
    dependencies=[Depends(parse_rate_limit)],
)
def parse_resume(body: ParseRequest | None = None, repo=Depends(get_repository)):
    return resume_service.parse_resume(repo, body.resume_id if body else None)


@router.delete(
    "/{resume_id}",
    status_code=status.HTTP_204_NO_CONTENT,
    responses=NOT_FOUND_RESPONSE,
    summary="Delete a resume and its file",
)
def delete_resume(resume_id: uuid.UUID, repo=Depends(get_repository)):
    resume_service.delete_resume(repo, resume_id)
    return Response(status_code=status.HTTP_204_NO_CONTENT)
