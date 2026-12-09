"""Create and verify a PostgreSQL custom-format backup using pg_dump / pg_restore.

Usage (from backend/):
    .\\.venv\\Scripts\\python.exe .\\scripts\\backup_database.py

Security guarantees:
- Reads credentials from backend/.env; passes PGPASSWORD only in child process env.
- Never prints passwords or connection strings containing secrets.
- Saves dump files in gitignored `backups/` directory at project root.
- Verifies dump integrity via `pg_restore --list` and optional isolated restore test.
"""
import argparse
from datetime import datetime
import os
from pathlib import Path
import subprocess
import sys

import psycopg
from dotenv import dotenv_values
from psycopg import sql

BACKEND = Path(__file__).resolve().parents[1]
WORKSPACE = BACKEND.parent
PG_BIN = WORKSPACE / 'frontend' / '.tools' / 'pgsql' / 'bin'
PG_DUMP = PG_BIN / 'pg_dump.exe'
PG_RESTORE = PG_BIN / 'pg_restore.exe'


def main() -> int:
    parser = argparse.ArgumentParser()
    parser.add_argument(
        '--output',
        default=str(WORKSPACE / 'backups' / f'smart_parking_ai_{datetime.now().strftime("%Y-%m-%d_%H%M%S")}.dump'),
        help='Output custom dump path (.dump)',
    )
    parser.add_argument('--skip-restore-test', action='store_true')
    args = parser.parse_args()

    if not PG_DUMP.exists() or not PG_RESTORE.exists():
        print('Error: pg_dump.exe or pg_restore.exe not found in frontend/.tools/pgsql/bin', file=sys.stderr)
        return 1

    env_vals = dotenv_values(BACKEND / '.env')
    db_host = env_vals.get('DB_HOST', 'localhost')
    db_port = env_vals.get('DB_PORT', '5432')
    db_name = env_vals.get('DB_NAME', 'smart_parking_ai')
    db_user = env_vals.get('DB_USER', 'parking_user')
    db_password = env_vals.get('DB_PASSWORD', '')
    admin_password = env_vals.get('POSTGRES_PASSWORD', '')

    if not db_password:
        print('Error: DB_PASSWORD missing in backend/.env', file=sys.stderr)
        return 1

    out_path = Path(args.output)
    out_path.parent.mkdir(parents=True, exist_ok=True)

    child_env = os.environ.copy()
    child_env['PGPASSWORD'] = db_password

    dump_cmd = [
        str(PG_DUMP),
        '-h', db_host,
        '-p', str(db_port),
        '-U', db_user,
        '-d', db_name,
        '-Fc',
        '--no-owner',
        '-f', str(out_path),
    ]
    res = subprocess.run(dump_cmd, env=child_env, stdout=subprocess.PIPE, stderr=subprocess.PIPE, text=True)
    if res.returncode != 0:
        print(f'pg_dump failed (exit {res.returncode}): {res.stderr.strip()}', file=sys.stderr)
        return res.returncode

    size_bytes = out_path.stat().st_size
    print(f'PG_DUMP_OK: {out_path} ({size_bytes} bytes)')

    list_res = subprocess.run(
        [str(PG_RESTORE), '--list', str(out_path)],
        stdout=subprocess.PIPE,
        stderr=subprocess.PIPE,
        text=True,
    )
    if list_res.returncode != 0:
        print(f'pg_restore --list failed: {list_res.stderr.strip()}', file=sys.stderr)
        return list_res.returncode

    toc_lines = [line for line in list_res.stdout.splitlines() if line and not line.startswith(';')]
    print(f'PG_RESTORE_LIST_OK: {len(toc_lines)} archive entries verified')

    if not args.skip_restore_test and admin_password:
        test_db = 'smart_parking_ai_restore_verify'
        with psycopg.connect(
            host=db_host,
            port=int(db_port),
            user='parking',
            password=admin_password,
            dbname='postgres',
            autocommit=True,
        ) as conn:
            conn.execute(sql.SQL('DROP DATABASE IF EXISTS {}').format(sql.Identifier(test_db)))
            conn.execute(sql.SQL('CREATE DATABASE {}').format(sql.Identifier(test_db)))
        try:
            admin_env = os.environ.copy()
            admin_env['PGPASSWORD'] = admin_password
            restore_res = subprocess.run(
                [
                    str(PG_RESTORE),
                    '-h', db_host,
                    '-p', str(db_port),
                    '-U', 'parking',
                    '-d', test_db,
                    '--no-owner',
                    '--no-privileges',
                    str(out_path),
                ],
                env=admin_env,
                stdout=subprocess.PIPE,
                stderr=subprocess.PIPE,
                text=True,
            )
            if restore_res.returncode != 0:
                print(f'Isolated restore test failed: {restore_res.stderr.strip()}', file=sys.stderr)
                return restore_res.returncode

            with psycopg.connect(
                host=db_host,
                port=int(db_port),
                user='parking',
                password=admin_password,
                dbname=test_db,
            ) as conn:
                tables_cnt = conn.execute(
                    "SELECT count(*) FROM information_schema.tables WHERE table_schema = 'public'"
                ).fetchone()[0]
                slots_cnt = conn.execute('SELECT count(*) FROM parking_slots').fetchone()[0]
                users_cnt = conn.execute('SELECT count(*) FROM users').fetchone()[0]
            print(f'ISOLATED_RESTORE_TEST_OK: tables={tables_cnt}, slots={slots_cnt}, users={users_cnt}')
        finally:
            with psycopg.connect(
                host=db_host,
                port=int(db_port),
                user='parking',
                password=admin_password,
                dbname='postgres',
                autocommit=True,
            ) as conn:
                conn.execute(sql.SQL('DROP DATABASE IF EXISTS {}').format(sql.Identifier(test_db)))

    return 0


if __name__ == '__main__':
    raise SystemExit(main())
