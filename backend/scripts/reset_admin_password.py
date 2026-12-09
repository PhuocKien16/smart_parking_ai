"""Synchronize the existing Admin account password hash in PostgreSQL from backend/.env.

Usage (from backend/):
    .\\.venv\\Scripts\\python.exe .\\scripts\\reset_admin_password.py

Security guarantees:
- Reads ADMIN_EMAIL and ADMIN_PASSWORD exclusively from backend/.env.
- Enforces minimum 12-character password policy via Pydantic Settings (hide_input_in_errors=True).
- Updates ONLY password_hash inside a database transaction for the existing account.
- Never prints passwords or hashes, never creates duplicate users, and never alters roles or operational records.
"""
from pathlib import Path
import sys

from pydantic import ValidationError
from sqlalchemy import select
from sqlalchemy.exc import SQLAlchemyError

BACKEND_DIR = Path(__file__).resolve().parents[1]
if str(BACKEND_DIR) not in sys.path:
    sys.path.insert(0, str(BACKEND_DIR))

from app.core.config import Settings  # noqa: E402
from app.core.database import make_engine, make_session_factory  # noqa: E402
from app.core.security import hash_password  # noqa: E402
from app.models.entities import User  # noqa: E402


def reset_admin_password(settings: Settings | None = None) -> tuple[str, str]:
    """Update password_hash for ADMIN_EMAIL in PostgreSQL. Returns (email, role)."""
    if settings is None:
        settings = Settings()

    if len(settings.admin_password) < 12:
        raise ValueError('ADMIN_PASSWORD must be at least 12 characters long.')

    target_email = settings.admin_email.strip().lower()
    engine = make_engine(settings.database_url)
    try:
        session_factory = make_session_factory(engine)
        with session_factory.begin() as db:
            user = db.scalar(select(User).where(User.email == target_email))
            if user is None:
                raise LookupError(
                    f'Account "{target_email}" does not exist in users table. '
                    'Run "python -m app.services.seed_service" first.'
                )
            user.password_hash = hash_password(settings.admin_password)
            role = user.role
            email = user.email
        return email, role
    finally:
        engine.dispose()


def main() -> int:
    try:
        email, role = reset_admin_password()
    except ValidationError as exc:
        print('Configuration error in backend/.env (sensitive values hidden):', file=sys.stderr)
        for err in exc.errors(include_input=False):
            loc = '.'.join(str(part) for part in err.get('loc', ()))
            print(f'  - {loc}: {err.get("msg")}', file=sys.stderr)
        return 1
    except (LookupError, ValueError) as exc:
        print(f'Error: {exc}', file=sys.stderr)
        return 1
    except SQLAlchemyError as exc:
        print(f'Database error while updating Admin password: {exc.__class__.__name__}', file=sys.stderr)
        return 1

    print(f'Admin password hash updated successfully for "{email}" (role={role}).')
    return 0


if __name__ == '__main__':
    raise SystemExit(main())
