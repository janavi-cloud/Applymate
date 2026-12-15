"""AI help with application questions (Gemini, server-side only)."""

from fastapi import APIRouter, Depends

from app.dependencies import ai_rate_limit, get_gemini, get_repository
from app.schemas.ai import (
    AnalyzeQuestionRequest,
    AnalyzeQuestionResult,
    GenerateAnswerRequest,
    GenerateAnswerResult,
)
from app.schemas.common import ErrorResponse
from app.services import answer_service

router = APIRouter(prefix="/ai", tags=["AI"], dependencies=[Depends(ai_rate_limit)])

AI_ERRORS = {
    429: {"model": ErrorResponse, "description": "Rate limit or AI quota reached"},
    502: {"model": ErrorResponse, "description": "The AI returned an unusable answer"},
    503: {"model": ErrorResponse, "description": "The AI service is unavailable"},
    504: {"model": ErrorResponse, "description": "The AI took too long"},
}


@router.post(
    "/analyze-question",
    response_model=AnalyzeQuestionResult,
    responses=AI_ERRORS,
    summary="Classify an application question",
    description="Says what kind of question it is, which profile fields answer it and what is "
    "missing. Uses rules first; Gemini only when no rule matches (only the question and job title "
    "are sent).",
)
def analyze_question(body: AnalyzeQuestionRequest, repo=Depends(get_repository), gemini=Depends(get_gemini)):
    return answer_service.analyze_question(repo, gemini, body)


@router.post(
    "/generate-answer",
    response_model=GenerateAnswerResult,
    responses=AI_ERRORS,
    summary="Draft an answer from my saved profile",
    description="Returns a draft for the user to review and approve; nothing is saved. The AI may "
    "only use the user's saved data and notes; when they are not enough it lists what is missing "
    "instead of inventing facts.",
)
def generate_answer(body: GenerateAnswerRequest, repo=Depends(get_repository), gemini=Depends(get_gemini)):
    return answer_service.generate_answer(repo, gemini, body)
