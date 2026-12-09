from fastapi import APIRouter, Depends, Query, Request

from app.api.deps import RepoDep, current_user, envelope
from app.models.entities import User
from app.repositories.parking_repository import ParkingRepository
from app.services.serializers import dashboard_overview, snapshot

router = APIRouter(prefix='/api/v1', tags=['Dashboard & State'])


@router.get('/dashboard/overview')
@router.get('/dashboard/summary')
def get_dashboard_overview(
    request: Request,
    range: str = Query(default='week', pattern='^(day|week|month)$'),
    excludeDemo: bool = Query(default=False),
    repo: ParkingRepository = RepoDep,
    user: User = Depends(current_user),
):
    settings = request.app.state.settings
    state = snapshot(repo, settings, user, exclude_demo=excludeDemo)
    return envelope(dashboard_overview(state, range, settings.timezone))


@router.get('/state')
def get_domain_state(
    request: Request,
    excludeDemo: bool = Query(default=False),
    repo: ParkingRepository = RepoDep,
    user: User = Depends(current_user),
):
    return envelope(snapshot(repo, request.app.state.settings, user, exclude_demo=excludeDemo))


@router.get('/activities')
def list_activities(
    request: Request,
    excludeDemo: bool = Query(default=False),
    repo: ParkingRepository = RepoDep,
    user: User = Depends(current_user),
):
    return envelope(snapshot(repo, request.app.state.settings, user, exclude_demo=excludeDemo)['activities'])
