from fastapi import APIRouter, Depends, HTTPException, Request

from app.api.deps import RepoDep, current_user, envelope
from app.core.security import issue_token, verify_password
from app.models.entities import User, now
from app.repositories.parking_repository import ParkingRepository
from app.schemas.parking import LoginRequest
from app.services.serializers import user_json

router = APIRouter(prefix='/api/v1/auth', tags=['Authentication'])


@router.post('/login')
def login(body: LoginRequest, request: Request, repo: ParkingRepository = RepoDep):
    user = repo.one(User, User.email == body.email.lower())
    if not user or not user.active or not verify_password(body.password, user.password_hash):
        raise HTTPException(status_code=401, detail='Email hoặc mật khẩu không hợp lệ.')
    user.last_login_at = now()
    token = issue_token(user.id, request.app.state.settings.jwt_secret, role=user.role)
    return envelope({
        'accessToken': token,
        'tokenType': 'bearer',
        'user': user_json(user),
    })


@router.get('/me')
def get_me(user: User = Depends(current_user)):
    return envelope(user_json(user))
