"""Automated Database Acceptance Verification (Phases 3, 4, 5, 6) as non-superuser parking_user."""
import os
from pathlib import Path
import subprocess
import sys

import psycopg
from dotenv import dotenv_values

BACKEND = Path(__file__).resolve().parents[1]
WORKSPACE = BACKEND.parent
PY = sys.executable
PG_ISREADY = WORKSPACE / 'frontend' / '.tools' / 'pgsql' / 'bin' / 'pg_isready.exe'


def run_cmd(cmd: list[str], cwd: Path, env: dict[str, str] | None = None) -> None:
    print(f'\n>>> Running: {" ".join(cmd)}')
    res = subprocess.run(cmd, cwd=str(cwd), env=env, text=True)
    if res.returncode != 0:
        raise RuntimeError(f'Command failed with exit code {res.returncode}: {cmd}')


def main() -> None:
    run_cmd([PY, '-u', str(BACKEND / 'scripts' / 'local_database.py'), 'start'], WORKSPACE)
    try:
        if PG_ISREADY.exists():
            run_cmd([str(PG_ISREADY), '-h', '127.0.0.1', '-p', '5432'], WORKSPACE)

        env_vals = dotenv_values(BACKEND / '.env')
        db_url = env_vals['DATABASE_URL']
        assert db_url and 'parking_user:' in db_url, 'DATABASE_URL must use parking_user'

        # Phase 5: Alembic current -> upgrade head -> current -> check + idempotent seed (x2)
        run_cmd([PY, '-u', '-m', 'alembic', 'current'], BACKEND)
        run_cmd([PY, '-u', '-m', 'alembic', 'upgrade', 'head'], BACKEND)
        run_cmd([PY, '-u', '-m', 'alembic', 'current'], BACKEND)
        run_cmd([PY, '-u', '-m', 'alembic', 'check'], BACKEND)
        run_cmd([PY, '-u', '-m', 'app.services.seed_service'], BACKEND)
        run_cmd([PY, '-u', '-m', 'app.services.seed_service'], BACKEND)

        # Phase 6: Real SQL Acceptance Queries strictly as parking_user
        print('\n=== PHASE 6: DATABASE ACCEPTANCE QUERIES (AS parking_user) ===')
        pg_dsn = db_url.replace('postgresql+psycopg://', 'postgresql://')
        with psycopg.connect(pg_dsn) as conn:
            cur_db, cur_user, is_super = conn.execute(
                'SELECT current_database(), current_user, '
                '(SELECT rolsuper FROM pg_roles WHERE rolname = current_user)'
            ).fetchone()
            version = conn.execute('SELECT version()').fetchone()[0]
            tables = [
                r[0]
                for r in conn.execute(
                    "SELECT table_name FROM information_schema.tables "
                    "WHERE table_schema = 'public' ORDER BY table_name"
                ).fetchall()
            ]
            slots = conn.execute(
                'SELECT id, sensor_id, occupied FROM parking_slots ORDER BY id'
            ).fetchall()
            sessions_count = conn.execute('SELECT count(*) FROM parking_sessions').fetchone()[0]
            devices_endpoints = conn.execute(
                "SELECT id, endpoint FROM device_states WHERE id IN ('backend_api','websocket') ORDER BY id"
            ).fetchall()

        print(f'current_database() = {cur_db}')
        print(f'current_user       = {cur_user} (rolsuper={is_super})')
        print(f'version()          = {version}')
        print(f'public tables ({len(tables)}): {", ".join(tables)}')
        print(f'parking_slots ({len(slots)}): {slots}')
        print(f'parking_sessions count = {sessions_count}')
        print(f'device endpoints   = {devices_endpoints}')

        assert cur_db == 'smart_parking_ai'
        assert cur_user == 'parking_user'
        assert is_super is False, 'parking_user must NOT be superuser!'
        assert [s[0] for s in slots] == ['A01', 'A02', 'A03', 'A04']
        assert dict(devices_endpoints)['backend_api'] == 'http://localhost:8888'
        assert dict(devices_endpoints)['websocket'] == 'ws://localhost:8888/ws'

        # Run full pytest suite against isolated PostgreSQL schema as parking_user
        test_env = os.environ.copy()
        test_env['TEST_DATABASE_URL'] = db_url
        run_cmd([PY, '-u', '-m', 'pytest', '-v'], BACKEND, env=test_env)
        print('\nDB_ACCEPTANCE_AND_PYTEST_PASS')
    finally:
        run_cmd([PY, '-u', str(BACKEND / 'scripts' / 'local_database.py'), 'stop'], WORKSPACE)


if __name__ == '__main__':
    main()
