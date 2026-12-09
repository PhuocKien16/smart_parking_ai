from fastapi import APIRouter, Depends, Request

from app.api.deps import RepoDep, current_user, envelope
from app.core.exceptions import DomainError
from app.models.entities import User
from app.repositories.parking_repository import ParkingRepository
from app.services.serializers import snapshot

router = APIRouter(prefix='/api/v1', tags=['Parking Slots'])


@router.get('/parking-slots')
@router.get('/slots')
def list_parking_slots(
    request: Request,
    repo: ParkingRepository = RepoDep,
    user: User = Depends(current_user),
):
    return envelope(snapshot(repo, request.app.state.settings, user)['slots'])


@router.get('/parking-slots/{slot_id}')
@router.get('/slots/{slot_id}')
def get_parking_slot(
    slot_id: str,
    request: Request,
    repo: ParkingRepository = RepoDep,
    user: User = Depends(current_user),
):
    slots = snapshot(repo, request.app.state.settings, user)['slots']
    found = next((s for s in slots if s['id'] == slot_id.upper()), None)
    if not found:
        raise DomainError('NOT_FOUND', f'Không tìm thấy vị trí đỗ xe {slot_id}.', 404)
    return envelope(found)
