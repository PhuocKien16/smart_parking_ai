from fastapi import APIRouter, Depends, Query, Request

from app.api.deps import RepoDep, current_user, envelope
from app.models.entities import User
from app.repositories.parking_repository import ParkingRepository
from app.services.serializers import dashboard_overview, revenue_analytics, snapshot, traffic_analytics

router = APIRouter(prefix='/api/v1', tags=['Analytics'])


@router.get('/analytics/traffic')
def get_traffic_analytics(
    request: Request,
    range: str = Query(default='week', pattern='^(day|week|month)$'),
    excludeDemo: bool = Query(default=False),
    repo: ParkingRepository = RepoDep,
    user: User = Depends(current_user),
):
    settings = request.app.state.settings
    state = snapshot(repo, settings, user, exclude_demo=excludeDemo)
    return envelope(traffic_analytics(state, range, settings.timezone))


@router.get('/analytics/revenue')
def get_revenue_analytics(
    request: Request,
    range: str = Query(default='week', pattern='^(day|week|month)$'),
    excludeDemo: bool = Query(default=False),
    repo: ParkingRepository = RepoDep,
    user: User = Depends(current_user),
):
    settings = request.app.state.settings
    state = snapshot(repo, settings, user, exclude_demo=excludeDemo)
    return envelope(revenue_analytics(state, range, settings.timezone))


@router.get('/reports')
def get_combined_report(
    request: Request,
    range: str = Query(default='week', pattern='^(day|week|month)$'),
    excludeDemo: bool = Query(default=False),
    repo: ParkingRepository = RepoDep,
    user: User = Depends(current_user),
):
    settings = request.app.state.settings
    state = snapshot(repo, settings, user, exclude_demo=excludeDemo)
    return envelope(dashboard_overview(state, range, settings.timezone))
