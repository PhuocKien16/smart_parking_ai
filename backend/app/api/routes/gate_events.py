from fastapi import APIRouter, Depends, Query, Request

from app.api.deps import RepoDep, current_user, envelope, make_service, require_staff
from app.models.entities import GateEvent, RecognitionLog, User, Vehicle
from app.repositories.parking_repository import ParkingRepository
from app.schemas.parking import PassageConfirmationRequest, RecognitionRequest
from app.services.serializers import gate_event_json, utc

router = APIRouter(prefix='/api/v1', tags=['Gate Events'])


@router.get('/gate-events', operation_id='list_gate_events')
@router.get('/gate/events', operation_id='list_gate_events_alias')
def list_gate_events(
    excludeDemo: bool = Query(default=False),
    repo: ParkingRepository = RepoDep,
    user: User = Depends(current_user),
):
    vehicles = {v.id: v for v in repo.all(Vehicle)}
    recognitions = {r.id: r for r in repo.all(RecognitionLog)}
    events = sorted(repo.all(GateEvent), key=lambda g: utc(g.created_at), reverse=True)
    if excludeDemo:
        events = [e for e in events if not e.is_demo]
    return envelope([gate_event_json(e, vehicles, recognitions) for e in events])


@router.post('/gate/recognize', operation_id='initiate_gate_recognition')
def initiate_gate_recognition(
    body: RecognitionRequest,
    request: Request,
    repo: ParkingRepository = RepoDep,
    user: User = Depends(require_staff),
):
    return envelope(make_service(request, repo, user).recognize(body))


@router.post('/gate-events/{event_id}/confirm', operation_id='confirm_gate_passage')
@router.post('/gate/events/{event_id}/confirm', operation_id='confirm_gate_passage_alias')
def confirm_gate_passage(
    event_id: str,
    body: PassageConfirmationRequest,
    request: Request,
    repo: ParkingRepository = RepoDep,
    user: User = Depends(require_staff),
):
    return envelope(make_service(request, repo, user).confirm(event_id, body))


@router.post('/gate-events/{event_id}/cancel', operation_id='cancel_gate_event')
@router.post('/gate/events/{event_id}/cancel', operation_id='cancel_gate_event_alias')
def cancel_gate_event(
    event_id: str,
    request: Request,
    repo: ParkingRepository = RepoDep,
    user: User = Depends(require_staff),
):
    return envelope(make_service(request, repo, user).cancel(event_id))
