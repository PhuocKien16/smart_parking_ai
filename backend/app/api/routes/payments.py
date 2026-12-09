from fastapi import APIRouter, Depends, Query, Request

from app.api.deps import RepoDep, current_user, envelope, make_service, require_staff
from app.models.entities import User
from app.repositories.parking_repository import ParkingRepository
from app.services.serializers import snapshot

router = APIRouter(prefix='/api/v1/payments', tags=['Payments'])


@router.get('')
def list_payments(
    request: Request,
    excludeDemo: bool = Query(default=False),
    repo: ParkingRepository = RepoDep,
    user: User = Depends(current_user),
):
    return envelope(snapshot(repo, request.app.state.settings, user, exclude_demo=excludeDemo)['payments'])


@router.post('/{payment_id}/pay')
def mark_payment_paid(
    payment_id: str,
    request: Request,
    repo: ParkingRepository = RepoDep,
    user: User = Depends(require_staff),
):
    return envelope(make_service(request, repo, user).pay(payment_id))
