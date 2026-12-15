"""Numbers for the signed-in user's dashboard."""

from fastapi import APIRouter, Depends

from app.dependencies import get_repository
from app.schemas.dashboard import DashboardStats
from app.services import dashboard_service

router = APIRouter(prefix="/dashboard", tags=["Dashboard"])


@router.get(
    "/stats",
    response_model=DashboardStats,
    summary="My dashboard statistics",
    description="Application totals, status and platform breakdown, submitted applications per "
    "month (last 6 months), interview conversion, recent applications, upcoming follow-ups "
    "and profile completion.",
)
def get_dashboard_stats(repo=Depends(get_repository)):
    return dashboard_service.dashboard_stats(repo)
