from fastapi import APIRouter, Depends, Query, Request

from app.api.deps import RepoDep, current_user, envelope
from app.core.exceptions import DomainError
from app.models.entities import User
from app.repositories.parking_repository import ParkingRepository
from app.services.serializers import snapshot

router = APIRouter(prefix='/api/v1', tags=['Parking Sessions'])


@router.get('/parking-sessions')
@router.get('/sessions')
def list_parking_sessions(
    request: Request,
    excludeDemo: bool = Query(default=False),
    repo: ParkingRepository = RepoDep,
    user: User = Depends(current_user),
):
    return envelope(snapshot(repo, request.app.state.settings, user, exclude_demo=excludeDemo)['sessions'])


@router.get('/parking-sessions/active')
@router.get('/sessions/active')
def list_active_parking_sessions(
    request: Request,
    excludeDemo: bool = Query(default=False),
    repo: ParkingRepository = RepoDep,
    user: User = Depends(current_user),
):
    sessions = snapshot(repo, request.app.state.settings, user, exclude_demo=excludeDemo)['sessions']
    return envelope([s for s in sessions if s['status'] == 'ACTIVE'])


@router.get('/parking-sessions/{session_id}')
@router.get('/sessions/{session_id}')
def get_parking_session(
    session_id: str,
    request: Request,
    repo: ParkingRepository = RepoDep,
    user: User = Depends(current_user),
):
    sessions = snapshot(repo, request.app.state.settings, user)['sessions']
    found = next((s for s in sessions if s['id'] == session_id), None)
    if not found:
        raise DomainError('NOT_FOUND', 'Không tìm thấy phiên gửi xe.', 404)
    return envelope(found)
