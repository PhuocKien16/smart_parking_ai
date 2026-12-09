from fastapi import APIRouter, Depends, Request

from app.api.deps import RepoDep, current_user, envelope, make_service, require_device_token
from app.models.entities import DeviceState, User, now
from app.repositories.parking_repository import ParkingRepository
from app.schemas.parking import DeviceStatusUpdate, Esp32SyncRequest
from app.services.serializers import snapshot

router = APIRouter(prefix='/api/v1/devices', tags=['Device Monitoring'])


@router.get('/status')
@router.get('')
def get_devices_status(
    request: Request,
    repo: ParkingRepository = RepoDep,
    user: User = Depends(current_user),
):
    return envelope(snapshot(repo, request.app.state.settings, user)['devices'])


@router.post('/esp32/sync', dependencies=[Depends(require_device_token)])
def esp32_telemetry_sync(
    body: Esp32SyncRequest,
    request: Request,
    repo: ParkingRepository = RepoDep,
):
    return make_service(request, repo).sync(body)


@router.post('/camera_ai/heartbeat', dependencies=[Depends(require_device_token)])
def camera_ai_heartbeat(
    body: DeviceStatusUpdate,
    request: Request,
    repo: ParkingRepository = RepoDep,
):
    svc = make_service(request, repo)
    device = svc.require(DeviceState, 'camera_ai')
    device.status = body.status
    device.last_seen = now()
    device.is_simulated = request.app.state.settings.simulation_mode
    svc.emit('device_status_updated', deviceId='camera_ai', status=body.status)
    return envelope({'ok': True})
