from fastapi import APIRouter, Depends, Request

from app.api.deps import RepoDep, envelope, make_service, require_admin
from app.models.entities import User
from app.repositories.parking_repository import ParkingRepository
from app.schemas.parking import PricingUpdate, RoleUpdate
from app.services.serializers import user_json

router = APIRouter(prefix='/api/v1', tags=['Users & Settings'])


@router.get('/users')
def list_users(
    repo: ParkingRepository = RepoDep,
    user: User = Depends(require_admin),
):
    return envelope([user_json(u) for u in repo.all(User)])


@router.patch('/users/{user_id}/role')
def update_user_role(
    user_id: str,
    body: RoleUpdate,
    request: Request,
    repo: ParkingRepository = RepoDep,
    user: User = Depends(require_admin),
):
    updated = make_service(request, repo, user).set_role(user_id, body.role)
    return envelope({'ok': True, 'user': user_json(updated)})


@router.patch('/settings/pricing')
def update_pricing_settings(
    body: PricingUpdate,
    request: Request,
    repo: ParkingRepository = RepoDep,
    user: User = Depends(require_admin),
):
    make_service(request, repo, user).pricing(body)
    return envelope({'ok': True})
