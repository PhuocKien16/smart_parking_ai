"""Legacy ESP32 / ai_server endpoint compatibility layer."""
from fastapi import APIRouter, Depends, Request

from app.api.deps import RepoDep, current_user, envelope, make_service, require_device_token
from app.core.exceptions import DomainError
from app.models.entities import User
from app.repositories.parking_repository import ParkingRepository
from app.schemas.parking import Esp32SyncRequest
from app.services.serializers import snapshot

router = APIRouter(tags=['Legacy ESP32 Compatibility'])


@router.post('/api/esp32/sync', dependencies=[Depends(require_device_token)])
def legacy_esp32_sync(
    body: Esp32SyncRequest,
    request: Request,
    repo: ParkingRepository = RepoDep,
):
    return make_service(request, repo).sync(body)


@router.get('/api/status')
def legacy_status(
    request: Request,
    repo: ParkingRepository = RepoDep,
    user: User = Depends(current_user),
):
    return envelope(snapshot(repo, request.app.state.settings, user))


@router.post('/api/gate/trigger')
@router.post('/api/gate/scan_now')
@router.post('/api/gate/manual')
def legacy_gate_protocol_rejected():
    raise DomainError(
        'PROTOCOL_UPGRADE_REQUIRED',
        'Protocol cũ thiếu direction/eventId/passage confirmation. Xem API_CONTRACT.md để nâng cấp.',
        410,
    )
