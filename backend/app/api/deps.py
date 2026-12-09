import hmac
from typing import Any

import jwt
from fastapi import Depends, Header, HTTPException, Request

from app.core.security import decode_token
from app.models.entities import User
from app.repositories.parking_repository import ParkingRepository
from app.services.parking_service import ParkingService


def envelope(value: Any) -> dict[str, Any]:
    return {'data': value}


def get_repo(request: Request):
    sessions = request.app.state.sessions
    hub = request.app.state.hub
    queued_events: list[tuple[str, dict]] = []
    with sessions.begin() as db:
        repo = ParkingRepository(db)
        repo.lock_gate()
        repo.queued_events = queued_events
        yield repo
    for event_type, payload in queued_events:
        hub.publish(event_type, payload)
    if queued_events:
        hub.publish('invalidate', {'events': [e[0] for e in queued_events]})


RepoDep = Depends(get_repo, scope='function')


def authenticate_token_value(token: str, repo: ParkingRepository, secret: str) -> User:
    try:
        decoded = decode_token(token, secret)
        user = repo.get(User, decoded['sub'])
        if user is None or not user.active:
            raise ValueError('Inactive or missing user')
        return user
    except (jwt.InvalidTokenError, ValueError, KeyError):
        raise HTTPException(status_code=401, detail='Phiên đăng nhập không hợp lệ hoặc đã hết hạn.')


def current_user(
    request: Request,
    authorization: str = Header(default=''),
    repo: ParkingRepository = RepoDep,
) -> User:
    if not authorization.startswith('Bearer '):
        raise HTTPException(status_code=401, detail='Cần đăng nhập để truy cập tài nguyên này.')
    return authenticate_token_value(authorization[7:], repo, request.app.state.settings.jwt_secret)


def require_staff(user: User = Depends(current_user)) -> User:
    """Allows ADMIN, STAFF, and OPERATOR roles (blocks read-only VIEWER)."""
    if user.role not in ('ADMIN', 'STAFF', 'OPERATOR'):
        raise HTTPException(status_code=403, detail='Cần quyền nhân viên vận hành (STAFF/OPERATOR) hoặc ADMIN.')
    return user


def require_admin(user: User = Depends(current_user)) -> User:
    if user.role != 'ADMIN':
        raise HTTPException(status_code=403, detail='Cần quyền quản trị viên (ADMIN).')
    return user


def require_device_token(request: Request, x_device_token: str = Header(default='')) -> None:
    expected = request.app.state.settings.device_token
    if not x_device_token or not hmac.compare_digest(x_device_token, expected):
        raise HTTPException(status_code=401, detail='Device token không hợp lệ.')


def make_service(request: Request, repo: ParkingRepository, actor: User | None = None) -> ParkingService:
    svc = ParkingService(
        repo=repo,
        settings=request.app.state.settings,
        vision=request.app.state.vision,
        actor=actor,
    )
    if hasattr(repo, 'queued_events'):
        svc.events_to_broadcast = repo.queued_events
    return svc
