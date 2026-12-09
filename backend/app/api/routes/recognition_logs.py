from fastapi import APIRouter, Depends, Query, Request

from app.api.deps import RepoDep, current_user, envelope, make_service, require_staff
from app.models.entities import User
from app.repositories.parking_repository import ParkingRepository
from app.schemas.parking import ManualReviewRequest
from app.services.serializers import snapshot

router = APIRouter(prefix='/api/v1', tags=['Recognition Logs'])


@router.get('/recognition-logs')
@router.get('/recognitions')
def list_recognition_logs(
    request: Request,
    excludeDemo: bool = Query(default=False),
    repo: ParkingRepository = RepoDep,
    user: User = Depends(current_user),
):
    return envelope(snapshot(repo, request.app.state.settings, user, exclude_demo=excludeDemo)['alprLogs'])


@router.post('/recognition-logs/{recognition_id}/manual-review')
def review_low_confidence_recognition(
    recognition_id: str,
    body: ManualReviewRequest,
    request: Request,
    repo: ParkingRepository = RepoDep,
    user: User = Depends(require_staff),
):
    return envelope(make_service(request, repo, user).manual_review(recognition_id, body))
