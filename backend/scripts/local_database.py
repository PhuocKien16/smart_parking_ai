"""Workspace-local PostgreSQL 17 lifecycle & non-superuser parking_user setup (127.0.0.1:5432)."""
import argparse
import os
from pathlib import Path
import secrets
import socket
import subprocess
import sys

import psycopg
from dotenv import dotenv_values
from psycopg import sql

BACKEND = Path(__file__).resolve().parents[1]
WORKSPACE = BACKEND.parent
LEGACY_FRONTEND = WORKSPACE / 'frontend'

BIN = (
    LEGACY_FRONTEND / '.tools' / 'pgsql' / 'bin'
    if (LEGACY_FRONTEND / '.tools' / 'pgsql' / 'bin' / 'pg_ctl.exe').exists()
    else WORKSPACE / '.tools' / 'pgsql' / 'bin'
)
RUNTIME = (
    LEGACY_FRONTEND / '.runtime'
    if (LEGACY_FRONTEND / '.runtime' / 'postgres' / 'PG_VERSION').exists()
    else WORKSPACE / '.runtime'
)
DATA = RUNTIME / 'postgres'
sys.stdout.reconfigure(encoding='utf-8')


def run(*args, capture: bool = True):
    if capture:
        result = subprocess.run(
            [str(a) for a in args],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            encoding='utf-8',
            errors='replace',
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0,
        )
        print(result.stdout, end='', flush=True)
        result.check_returncode()
    else:
        result = subprocess.run(
            [str(a) for a in args],
            stdin=subprocess.DEVNULL,
            stdout=subprocess.DEVNULL,
            stderr=subprocess.DEVNULL,
            close_fds=True,
            creationflags=subprocess.CREATE_NO_WINDOW if os.name == 'nt' else 0,
        )
        result.check_returncode()


def ensure_env() -> dict[str, str]:
    env_path = BACKEND / '.env'
    legacy_env_path = LEGACY_FRONTEND / 'backend' / '.env'

    values: dict[str, str] = {}
    if env_path.exists():
        values = {k: v for k, v in dotenv_values(env_path).items() if v is not None}
    elif legacy_env_path.exists():
        values = {k: v for k, v in dotenv_values(legacy_env_path).items() if v is not None}

    changed = not env_path.exists()

    def set_default(key: str, default_val: str):
        nonlocal changed
        if key not in values or not values[key]:
            values[key] = default_val
            changed = True

    set_default('POSTGRES_PASSWORD', secrets.token_urlsafe(24))
    set_default('DB_PASSWORD', secrets.token_urlsafe(24))
    set_default('DB_HOST', 'localhost')
    set_default('DB_PORT', '5432')
    set_default('DB_NAME', 'smart_parking_ai')
    set_default('DB_USER', 'parking_user')
    set_default('APP_HOST', '127.0.0.1')
    set_default('APP_PORT', '8888')
    set_default('JWT_SECRET', secrets.token_urlsafe(48))
    set_default('ADMIN_EMAIL', 'admin@smartparking.vn')
    set_default('ADMIN_PASSWORD', secrets.token_urlsafe(18))
    set_default('STAFF_EMAIL', 'staff@smartparking.vn')
    set_default('STAFF_PASSWORD', secrets.token_urlsafe(18))
    set_default('DEVICE_TOKEN', secrets.token_urlsafe(32))
    set_default('SIMULATION_MODE', 'true')
    set_default('ENABLE_CAMERA', 'false')
    set_default('AI_SOURCE_DIR', '../ai_server')

    expected_url = (
        f"postgresql+psycopg://{values['DB_USER']}:{values['DB_PASSWORD']}"
        f"@{values['DB_HOST']}:{values['DB_PORT']}/{values['DB_NAME']}"
    )
    if values.get('DATABASE_URL') != expected_url:
        values['DATABASE_URL'] = expected_url
        changed = True
    if values.get('APP_PORT') != '8888':
        values['APP_PORT'] = '8888'
        changed = True

    if changed:
        ordered = [f'{k}={v}' for k, v in values.items()]
        env_path.write_text('\n'.join(ordered) + '\n', encoding='utf-8')
    return values


def provision_database_and_user(env: dict[str, str]) -> None:
    admin_password = env['POSTGRES_PASSWORD']
    app_user = env['DB_USER']
    app_password = env['DB_PASSWORD']
    db_name = env['DB_NAME']

    with psycopg.connect(
        host='127.0.0.1',
        port=5432,
        user='parking',
        password=admin_password,
        dbname='postgres',
        autocommit=True,
    ) as conn:
        if not conn.execute('SELECT 1 FROM pg_database WHERE datname = %s', (db_name,)).fetchone():
            conn.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(db_name)))

        role_exists = conn.execute('SELECT 1 FROM pg_roles WHERE rolname = %s', (app_user,)).fetchone()
        if not role_exists:
            conn.execute(
                sql.SQL('CREATE ROLE {} WITH LOGIN PASSWORD {} NOSUPERUSER NOCREATEDB NOCREATEROLE').format(
                    sql.Identifier(app_user),
                    sql.Literal(app_password),
                )
            )
        else:
            conn.execute(
                sql.SQL('ALTER ROLE {} WITH LOGIN PASSWORD {} NOSUPERUSER NOCREATEDB NOCREATEROLE').format(
                    sql.Identifier(app_user),
                    sql.Literal(app_password),
                )
            )

        conn.execute(
            sql.SQL('GRANT CONNECT, TEMPORARY, CREATE ON DATABASE {} TO {}').format(
                sql.Identifier(db_name),
                sql.Identifier(app_user),
            )
        )

    with psycopg.connect(
        host='127.0.0.1',
        port=5432,
        user='parking',
        password=admin_password,
        dbname=db_name,
        autocommit=True,
    ) as conn:
        conn.execute(
            sql.SQL('GRANT USAGE, CREATE ON SCHEMA public TO {}').format(sql.Identifier(app_user))
        )
        conn.execute(
            sql.SQL('GRANT ALL PRIVILEGES ON ALL TABLES IN SCHEMA public TO {}').format(
                sql.Identifier(app_user)
            )
        )
        conn.execute(
            sql.SQL('GRANT ALL PRIVILEGES ON ALL SEQUENCES IN SCHEMA public TO {}').format(
                sql.Identifier(app_user)
            )
        )
        conn.execute(
            sql.SQL('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES TO {}').format(
                sql.Identifier(app_user)
            )
        )
        conn.execute(
            sql.SQL('ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO {}').format(
                sql.Identifier(app_user)
            )
        )
        # Ensure existing tables in public (including alembic_version) are owned by app_user for future DDL migrations.
        tables = conn.execute(
            "SELECT tablename FROM pg_tables WHERE schemaname = 'public'"
        ).fetchall()
        for (tbl,) in tables:
            conn.execute(
                sql.SQL('ALTER TABLE public.{} OWNER TO {}').format(
                    sql.Identifier(tbl),
                    sql.Identifier(app_user),
                )
            )


def start_cluster():
    RUNTIME.mkdir(parents=True, exist_ok=True)
    if not (BIN / 'initdb.exe').exists():
        raise RuntimeError('PostgreSQL binaries not found. Install PostgreSQL 17 on :5432 or use compose.yaml.')
    env = ensure_env()
    password = env['POSTGRES_PASSWORD']

    already_running = False
    with socket.socket() as probe:
        if probe.connect_ex(('127.0.0.1', 5432)) == 0:
            already_running = True

    if not already_running:
        if not (DATA / 'PG_VERSION').exists():
            pwfile = RUNTIME / 'initdb-password'
            pwfile.write_text(password, encoding='ascii')
            try:
                run(
                    BIN / 'initdb.exe',
                    '-D',
                    DATA,
                    '-U',
                    'parking',
                    '--pwfile',
                    pwfile,
                    '--auth',
                    'scram-sha-256',
                    '--encoding',
                    'UTF8',
                    '--locale',
                    'C',
                )
            finally:
                pwfile.unlink(missing_ok=True)
        run(
            BIN / 'pg_ctl.exe',
            '-D',
            DATA,
            '-l',
            RUNTIME / 'postgres.log',
            '-o',
            '-h 127.0.0.1 -p 5432 -c timezone=Asia/Ho_Chi_Minh',
            '-w',
            'start',
            capture=False,
        )

    provision_database_and_user(env)
    print('PostgreSQL 17 ready at localhost:5432/smart_parking_ai (app user: parking_user, non-superuser).')


def stop_cluster():
    run(BIN / 'pg_ctl.exe', '-D', DATA, 'stop', '-m', 'fast', '-w')


def status_cluster():
    run(BIN / 'pg_ctl.exe', '-D', DATA, 'status')


def main():
    parser = argparse.ArgumentParser()
    parser.add_argument('action', choices=['start', 'stop', 'status'])
    args = parser.parse_args()
    if args.action == 'start':
        start_cluster()
    elif args.action == 'stop':
        stop_cluster()
    else:
        status_cluster()


if __name__ == '__main__':
    main()
