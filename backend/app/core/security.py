import hashlib
import hmac
import secrets
from datetime import timedelta

import jwt

from app.models.entities import now


def hash_password(password: str) -> str:
    salt = secrets.token_hex(16)
    digest = hashlib.scrypt(password.encode('utf-8'), salt=salt.encode('utf-8'), n=16384, r=8, p=1).hex()
    return f'scrypt${salt}${digest}'


def verify_password(password: str, stored: str) -> bool:
    try:
        scheme, salt, expected = stored.split('$')
        if scheme != 'scrypt':
            return False
        actual = hashlib.scrypt(password.encode('utf-8'), salt=salt.encode('utf-8'), n=16384, r=8, p=1).hex()
        return hmac.compare_digest(actual, expected)
    except (ValueError, TypeError):
        return False


def issue_token(user_id: str, secret: str, role: str | None = None) -> str:
    issued_at = now()
    payload: dict[str, object] = {
        'sub': user_id,
        'iat': issued_at,
        'exp': issued_at + timedelta(hours=8),
    }
    if role:
        payload['role'] = role
    return jwt.encode(payload, secret, algorithm='HS256')


def decode_token(token: str, secret: str) -> dict:
    return jwt.decode(
        token,
        secret,
        algorithms=['HS256'],
        options={'require': ['sub', 'exp', 'iat']},
    )
