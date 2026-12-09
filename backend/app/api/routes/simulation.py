"""Authenticated, development-only software simulation endpoints.

All endpoints in this router verify SIMULATION_MODE=true and never send commands
to physical ESP32, servo, camera, or LCD hardware.
"""
from fastapi import APIRouter, Depends, Request

from app.api.deps import RepoDep, envelope, make_service, require_admin, require_staff
from app.models.entities import User
from app.repositories.parking_repository import ParkingRepository
from app.schemas.parking import (
    DeviceStatusUpdate,
    PassageConfirmationRequest,
    RecognitionRequest,
    SafetySensorUpdate,
)

router = APIRouter(prefix='/api/v1', tags=['Simulation (Development Only)'])


@router.post('/simulation/gate/recognize')
def simulate_gate_recognition(
    body: RecognitionRequest,
    request: Request,
    repo: ParkingRepository = RepoDep,
    user: User = Depends(require_staff),
):
    svc = make_service(request, repo, user)
    svc.simulation_only()
    result = svc.recognize(body)
    return envelope({**result, 'simulated': True, 'hardwareOutputEnabled': False})


@router.patch('/simulation/gate-events/{event_id}/safety')
@router.patch('/gate/events/{event_id}/safety')
def simulate_safety_beam(
    event_id: str,
    body: SafetySensorUpdate,
    request: Request,
    repo: ParkingRepository = RepoDep,
    user: User = Depends(require_staff),
):
    svc = make_service(request, repo, user)
    svc.simulation_only()
    svc.safety(event_id, body.blocked)
    return envelope({'ok': True, 'simulated': True, 'hardwareOutputEnabled': False})


@router.post('/simulation/gate-events/{event_id}/confirm')
def simulate_passage_confirmation(
    event_id: str,
    body: PassageConfirmationRequest,
    request: Request,
    repo: ParkingRepository = RepoDep,
    user: User = Depends(require_staff),
):
    svc = make_service(request, repo, user)
    svc.simulation_only()
    result = svc.confirm(event_id, body)
    return envelope({**result, 'simulated': True, 'hardwareOutputEnabled': False})


@router.post('/simulation/gate-events/{event_id}/cancel')
def simulate_gate_cancel(
    event_id: str,
    request: Request,
    repo: ParkingRepository = RepoDep,
    user: User = Depends(require_staff),
):
    svc = make_service(request, repo, user)
    svc.simulation_only()
    result = svc.cancel(event_id)
    return envelope({**result, 'simulated': True, 'hardwareOutputEnabled': False})


@router.post('/simulation/parking-slots/{slot_id}/toggle-sensor')
@router.post('/slots/{slot_id}/toggle-sensor')
def simulate_slot_ir_sensor(
    slot_id: str,
    request: Request,
    repo: ParkingRepository = RepoDep,
    user: User = Depends(require_staff),
):
    slot = make_service(request, repo, user).toggle_slot_sensor(slot_id.upper())
    return envelope({
        'ok': True,
        'slotId': slot.id,
        'occupied': slot.occupied,
        'simulated': True,
        'hardwareOutputEnabled': False,
    })


@router.patch('/simulation/devices/{device_id}/status')
@router.patch('/devices/{device_id}')
def simulate_device_status(
    device_id: str,
    body: DeviceStatusUpdate,
    request: Request,
    repo: ParkingRepository = RepoDep,
    user: User = Depends(require_admin),
):
    device = make_service(request, repo, user).update_device_status(device_id, body.status)
    return envelope({
        'ok': True,
        'deviceId': device.id,
        'status': device.status,
        'simulated': True,
        'hardwareOutputEnabled': False,
    })


@router.post('/simulation/demo-data/seed')
def seed_demo_data(
    request: Request,
    repo: ParkingRepository = RepoDep,
    user: User = Depends(require_admin),
):
    return envelope(make_service(request, repo, user).seed_explicit_demo_data())


@router.delete('/simulation/demo-data')
def clear_demo_data(
    request: Request,
    repo: ParkingRepository = RepoDep,
    user: User = Depends(require_admin),
):
    return envelope(make_service(request, repo, user).clear_explicit_demo_data())
