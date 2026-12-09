from fastapi import APIRouter, Depends, Query, Request

from app.api.deps import RepoDep, current_user, envelope, make_service, require_staff
from app.core.exceptions import DomainError
from app.models.entities import User, Vehicle
from app.repositories.parking_repository import ParkingRepository
from app.schemas.parking import VehicleCreate
from app.services.serializers import snapshot, vehicle_json

router = APIRouter(prefix='/api/v1/vehicles', tags=['Vehicles'])


@router.get('')
def list_vehicles(
    request: Request,
    excludeDemo: bool = Query(default=False),
    repo: ParkingRepository = RepoDep,
    user: User = Depends(current_user),
):
    return envelope(snapshot(repo, request.app.state.settings, user, exclude_demo=excludeDemo)['vehicles'])


@router.get('/{vehicle_id}')
def get_vehicle(
    vehicle_id: str,
    repo: ParkingRepository = RepoDep,
    user: User = Depends(current_user),
):
    vehicle = repo.get(Vehicle, vehicle_id)
    if not vehicle:
        raise DomainError('NOT_FOUND', 'Không tìm thấy phương tiện.', 404)
    return envelope(vehicle_json(vehicle))


@router.post('', status_code=201)
def create_vehicle(
    body: VehicleCreate,
    request: Request,
    repo: ParkingRepository = RepoDep,
    user: User = Depends(require_staff),
):
    vehicle = make_service(request, repo, user).add_vehicle(body)
    return envelope({'id': vehicle.id, **vehicle_json(vehicle)})
