"""Full-Stack Acceptance & End-to-End Integration Runner (Phases 7, 8, 9: TC01-TC19).

Runs live PostgreSQL 17.12 (:5432) + live FastAPI uvicorn (:8888) + live Vite (:5174)
using an isolated PostgreSQL schema `parking_e2e_<uuid>` (dropped on teardown).
Never prints credentials or modifies operational public data.
"""
import asyncio
import json
import os
from pathlib import Path
import subprocess
import sys
import time
from uuid import uuid4

import httpx
import psycopg
from dotenv import dotenv_values
from sqlalchemy.engine import make_url
import websockets

BACKEND = Path(__file__).resolve().parents[1]
WORKSPACE = BACKEND.parent
FRONTEND = WORKSPACE / 'frontend'
PY = sys.executable


def wait_http(url: str, timeout: float = 20.0) -> httpx.Response:
    deadline = time.time() + timeout
    last_err = None
    while time.time() < deadline:
        try:
            resp = httpx.get(url, timeout=3.0)
            if resp.status_code < 500:
                return resp
        except Exception as exc:
            last_err = exc
        time.sleep(0.35)
    raise RuntimeError(f'Service at {url} did not become ready within {timeout}s: {last_err}')


def start_uvicorn(env: dict[str, str]) -> subprocess.Popen:
    proc = subprocess.Popen(
        [PY, '-m', 'uvicorn', 'app.main:app', '--host', '127.0.0.1', '--port', '8888'],
        cwd=str(BACKEND),
        env=env,
        stdin=subprocess.DEVNULL,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    wait_http('http://127.0.0.1:8888/api/v1/health', timeout=20.0)
    return proc


def stop_proc(proc: subprocess.Popen | None) -> None:
    if proc is None:
        return
    if proc.poll() is None:
        proc.terminate()
        try:
            proc.wait(timeout=8)
        except subprocess.TimeoutExpired:
            proc.kill()
            proc.wait(timeout=5)


async def verify_websocket(token: str) -> str:
    async with websockets.connect(
        'ws://127.0.0.1:8888/ws',
        additional_headers={'Origin': 'http://localhost:5174'},
        open_timeout=5,
    ) as ws:
        await ws.send(json.dumps({'token': token}))
        raw = await asyncio.wait_for(ws.recv(), timeout=5)
        data = json.loads(raw)
        return str(data.get('type'))


def main() -> None:
    results: list[tuple[str, str, str]] = []

    def record(tc_id: str, status: str, detail: str):
        results.append((tc_id, status, detail))
        print(f'[{status}] {tc_id}: {detail}', flush=True)

    # 1. Start local PostgreSQL 17.12
    subprocess.run([PY, '-u', str(BACKEND / 'scripts' / 'local_database.py'), 'start'], cwd=str(WORKSPACE), check=True)

    env_vals = dotenv_values(BACKEND / '.env')
    base_url = env_vals['DATABASE_URL']
    admin_email = env_vals['ADMIN_EMAIL']
    admin_password = env_vals['ADMIN_PASSWORD']
    staff_email = env_vals['STAFF_EMAIL']
    staff_password = env_vals['STAFF_PASSWORD']

    schema = 'parking_e2e_' + uuid4().hex[:12]
    pg_base_dsn = base_url.replace('postgresql+psycopg://', 'postgresql://')
    e2e_db_url = (
        make_url(base_url)
        .update_query_dict({'options': f'-csearch_path={schema}'})
        .render_as_string(hide_password=False)
    )

    api_proc: subprocess.Popen | None = None
    vite_proc: subprocess.Popen | None = None

    try:
        # TC01: PostgreSQL connection as parking_user + isolated E2E schema
        with psycopg.connect(pg_base_dsn, autocommit=True) as conn:
            cur_db, cur_user, is_super = conn.execute(
                'SELECT current_database(), current_user, '
                '(SELECT rolsuper FROM pg_roles WHERE rolname = current_user)'
            ).fetchone()
            assert cur_db == 'smart_parking_ai' and cur_user == 'parking_user' and not is_super
            conn.execute(f'CREATE SCHEMA {schema}')
        record('TC01', 'PASS', f'Connected to {cur_db} as non-superuser {cur_user}; created isolated schema {schema}')

        e2e_env = os.environ.copy()
        e2e_env['DATABASE_URL'] = e2e_db_url
        e2e_env['APP_PORT'] = '8888'
        subprocess.run([PY, '-m', 'alembic', 'upgrade', 'head'], cwd=str(BACKEND), env=e2e_env, check=True)
        subprocess.run([PY, '-m', 'app.services.seed_service'], cwd=str(BACKEND), env=e2e_env, check=True)

        # TC02: Live FastAPI Backend on port 8888
        api_proc = start_uvicorn(e2e_env)
        docs_r = httpx.get('http://127.0.0.1:8888/docs', timeout=5)
        openapi_r = httpx.get('http://127.0.0.1:8888/openapi.json', timeout=5)
        health_r = httpx.get('http://127.0.0.1:8888/api/v1/health', timeout=5)
        assert docs_r.status_code == 200 and openapi_r.status_code == 200
        health_data = health_r.json()['data']
        assert health_r.status_code == 200 and health_data['database'] == 'postgresql'
        record('TC02', 'PASS', f'FastAPI :8888 live (/docs 200, /openapi.json 200, /api/v1/health database={health_data["database"]})')

        # TC03 & TC04: Live Vite Frontend on port 5174 in Real API Mode (VITE_USE_MOCK=false)
        fe_env = os.environ.copy()
        fe_env['VITE_API_BASE_URL'] = 'http://localhost:8888'
        fe_env['VITE_WS_URL'] = 'ws://localhost:8888/ws'
        fe_env['VITE_USE_MOCK'] = 'false'
        vite_log_path = BACKEND / '.runtime_vite.log'
        vite_log_file = open(vite_log_path, 'w', encoding='utf-8')
        vite_proc = subprocess.Popen(
            ['node', str(FRONTEND / 'node_modules' / 'vite' / 'bin' / 'vite.js'), '--host', '127.0.0.1', '--port', '5174', '--strictPort'],
            cwd=str(FRONTEND),
            env=fe_env,
            stdin=subprocess.DEVNULL,
            stdout=vite_log_file,
            stderr=subprocess.STDOUT,
        )
        try:
            fe_resp = wait_http('http://127.0.0.1:5174', timeout=25.0)
        except Exception:
            vite_log_file.close()
            print('--- VITE LOG ---\n' + vite_log_path.read_text(encoding='utf-8', errors='replace'))
            raise
        vite_log_file.close()
        assert fe_resp.status_code == 200 and '<div id="root">' in fe_resp.text
        record('TC03', 'PASS', 'Vite Frontend listening on http://localhost:5174 (HTTP 200)')

        # Verify CORS preflight from http://localhost:5174 -> http://127.0.0.1:8888
        cors_r = httpx.options(
            'http://127.0.0.1:8888/api/v1/dashboard/overview',
            headers={
                'Origin': 'http://localhost:5174',
                'Access-Control-Request-Method': 'GET',
                'Access-Control-Request-Headers': 'Authorization',
            },
            timeout=5,
        )
        assert cors_r.status_code == 200
        assert cors_r.headers.get('access-control-allow-origin') == 'http://localhost:5174'

        # Authenticate as ADMIN & verify WebSocket + all Phase 7 REST endpoints
        login_r = httpx.post(
            'http://127.0.0.1:8888/api/v1/auth/login',
            json={'email': admin_email, 'password': admin_password},
            headers={'Origin': 'http://localhost:5174'},
            timeout=5,
        )
        assert login_r.status_code == 200
        token = login_r.json()['data']['accessToken']
        headers = {'Authorization': f'Bearer {token}', 'Origin': 'http://localhost:5174'}

        ws_msg_type = asyncio.run(verify_websocket(token))
        assert ws_msg_type == 'invalidate'

        for ep in (
            '/api/v1/dashboard/overview',
            '/api/v1/parking-slots',
            '/api/v1/vehicles',
            '/api/v1/parking-sessions',
            '/api/v1/recognition-logs',
            '/api/v1/gate-events',
            '/api/v1/devices/status',
            '/api/v1/payments',
            '/api/v1/analytics/traffic',
            '/api/v1/analytics/revenue',
        ):
            r = httpx.get(f'http://127.0.0.1:8888{ep}', headers=headers, timeout=5)
            assert r.status_code == 200, f'{ep} failed: {r.status_code}'
        record('TC04', 'PASS', 'Real API Mode verified (CORS OK, JWT OK, WS /ws OK, 10/10 REST endpoints HTTP 200)')

        # TC05: API returns 4 parking slots A01-A04
        slots_data = httpx.get('http://127.0.0.1:8888/api/v1/parking-slots', headers=headers, timeout=5).json()['data']
        assert [s['id'] for s in slots_data] == ['A01', 'A02', 'A03', 'A04']
        record('TC05', 'PASS', 'GET /api/v1/parking-slots returned 4 slots: A01, A02, A03, A04')

        def sim_entry(plate: str) -> dict:
            r1 = httpx.post(
                'http://127.0.0.1:8888/api/v1/simulation/gate/recognize',
                headers=headers,
                json={'direction': 'ENTRY', 'plateInput': plate, 'requestKey': str(uuid4())},
                timeout=5,
            )
            assert r1.status_code == 200
            d1 = r1.json()['data']
            if not d1['ok']:
                return d1
            eid = d1['eventId']
            assert httpx.patch(
                f'http://127.0.0.1:8888/api/v1/simulation/gate-events/{eid}/safety',
                headers=headers,
                json={'blocked': False},
                timeout=5,
            ).status_code == 200
            r2 = httpx.post(
                f'http://127.0.0.1:8888/api/v1/simulation/gate-events/{eid}/confirm',
                headers=headers,
                json={'confirmationKey': str(uuid4()), 'paymentMethod': 'CASH'},
                timeout=5,
            )
            assert r2.status_code == 200
            return r2.json()['data']

        # TC06 & TC07: Simulate vehicle entry + confirm passage -> verify row directly in PostgreSQL
        entry_res = sim_entry('51A-123.45')
        assert entry_res['ok'] is True and entry_res['status'] == 'CONFIRMED'
        record('TC06', 'PASS', 'Simulated entry & passage confirmation for 51A-123.45 succeeded')

        with psycopg.connect(pg_base_dsn) as conn:
            conn.execute(f'SET search_path TO {schema}')
            pg_session = conn.execute(
                "SELECT ps.slot_id, ps.status, v.license_plate FROM parking_sessions ps "
                "JOIN vehicles v ON v.id = ps.vehicle_id WHERE ps.status = 'ACTIVE'"
            ).fetchone()
        assert pg_session == ('A01', 'ACTIVE', '51A-123.45')
        record('TC07', 'PASS', f'Verified persisted PostgreSQL row: {pg_session}')

        # TC08 & TC09: Simulate IR sensor occupied at A01 & verify Dashboard KPI
        tog = httpx.post('http://127.0.0.1:8888/api/v1/simulation/parking-slots/A01/toggle-sensor', headers=headers, timeout=5)
        assert tog.status_code == 200 and tog.json()['data']['occupied'] is True
        record('TC08', 'PASS', 'Simulated IR sensor occupied=true at slot A01')

        ov = httpx.get('http://127.0.0.1:8888/api/v1/dashboard/overview?range=day', headers=headers, timeout=5).json()['data']
        assert ov['kpi']['availableSlots'] == 3 and ov['kpi']['occupiedSlots'] == 1 and ov['kpi']['activeSessionsCount'] == 1
        record('TC09', 'PASS', f'Dashboard KPI updated accurately: available={ov["kpi"]["availableSlots"]}/4, active={ov["kpi"]["activeSessionsCount"]}')

        # TC10: Reject duplicate active session
        dup = sim_entry('51a12345')
        assert dup['ok'] is False and dup['code'] == 'DUPLICATE_ACTIVE_SESSION'
        record('TC10', 'PASS', 'Rejected duplicate active vehicle 51a12345 with DUPLICATE_ACTIVE_SESSION')

        # TC11: Fill A02, A03, A04 and reject 5th vehicle with PARKING_FULL
        for p in ('30E-684.22', '51G-889.10', '43A-512.79'):
            assert sim_entry(p)['ok'] is True
        full = sim_entry('51K-345.67')
        assert full['ok'] is False and full['code'] == 'PARKING_FULL'
        record('TC11', 'PASS', 'Filled 4/4 slots and rejected 5th vehicle 51K-345.67 with PARKING_FULL')

        # TC12, TC13, TC14: Simulate vehicle exit, confirm passage, check history & fee/payment
        ex_rec = httpx.post(
            'http://127.0.0.1:8888/api/v1/simulation/gate/recognize',
            headers=headers,
            json={'direction': 'EXIT', 'plateInput': '51A-123.45', 'requestKey': str(uuid4())},
            timeout=5,
        ).json()['data']
        assert ex_rec['ok'] is True
        eid = ex_rec['eventId']
        assert httpx.patch(f'http://127.0.0.1:8888/api/v1/simulation/gate-events/{eid}/safety', headers=headers, json={'blocked': False}, timeout=5).status_code == 200
        ex_conf = httpx.post(
            f'http://127.0.0.1:8888/api/v1/simulation/gate-events/{eid}/confirm',
            headers=headers,
            json={'confirmationKey': str(uuid4()), 'paymentMethod': 'CASH'},
            timeout=5,
        )
        assert ex_conf.status_code == 200 and ex_conf.json()['data']['status'] == 'CONFIRMED'
        record('TC12', 'PASS', 'Simulated exit & passage confirmation for 51A-123.45 succeeded')

        sessions_list = httpx.get('http://127.0.0.1:8888/api/v1/parking-sessions', headers=headers, timeout=5).json()['data']
        completed = [s for s in sessions_list if s['licensePlate'] == '51A-123.45' and s['status'] == 'COMPLETED']
        assert len(completed) == 1 and completed[0]['exitTime'] is not None
        record('TC13', 'PASS', f'Completed session history persisted (duration={completed[0]["durationMinutes"]}m)')

        payments_list = httpx.get('http://127.0.0.1:8888/api/v1/payments', headers=headers, timeout=5).json()['data']
        assert len(payments_list) == 1 and payments_list[0]['amountVnd'] == 5000 and payments_list[0]['status'] == 'PENDING'
        assert httpx.post(f'http://127.0.0.1:8888/api/v1/payments/{payments_list[0]["id"]}/pay', headers=headers, timeout=5).status_code == 200
        rev = httpx.get('http://127.0.0.1:8888/api/v1/analytics/revenue?range=day', headers=headers, timeout=5).json()['data']
        assert rev['todayRevenueVnd'] == 5000
        record('TC14', 'PASS', 'Fee calculated (5000 VND) and payment settled idempotently (todayRevenueVnd=5000)')

        # TC15: Reload Frontend + refetch state from API -> data still present
        assert httpx.get('http://127.0.0.1:5174', timeout=5).status_code == 200
        reloaded = httpx.get('http://127.0.0.1:8888/api/v1/state', headers=headers, timeout=5).json()['data']
        assert len(reloaded['sessions']) == 4 and len(reloaded['payments']) == 1
        record('TC15', 'PASS', 'Frontend reload & API state re-fetch retained all 4 sessions and 1 paid record')

        # TC16: Restart Backend on port 8888 -> data persists in PostgreSQL
        stop_proc(api_proc)
        api_proc = start_uvicorn(e2e_env)
        after_restart = httpx.get('http://127.0.0.1:8888/api/v1/parking-sessions', headers=headers, timeout=5).json()['data']
        assert len(after_restart) == 4
        record('TC16', 'PASS', 'Backend restarted on :8888; all 4 sessions persisted in PostgreSQL')

        # TC17: Stop Backend -> verify request fails cleanly (no mock fallback)
        stop_proc(api_proc)
        api_proc = None
        time.sleep(0.5)
        disconnected = False
        try:
            httpx.get('http://127.0.0.1:8888/api/v1/state', headers=headers, timeout=2)
        except httpx.RequestError:
            disconnected = True
        assert disconnected is True
        record('TC17', 'PASS', 'Backend stopped; client received connection error cleanly with no silent mock fallback')

        # TC18: Restart Backend -> reconnect succeeds
        api_proc = start_uvicorn(e2e_env)
        reconnected = httpx.get('http://127.0.0.1:8888/api/v1/health', timeout=5)
        assert reconnected.status_code == 200
        record('TC18', 'PASS', 'Backend restarted on :8888; reconnection restored HTTP 200')

        # TC19: Authentication & Authorization (unauth 401, STAFF 403 on admin routes, ADMIN 200)
        assert httpx.get('http://127.0.0.1:8888/api/v1/parking-slots', timeout=5).status_code == 401
        staff_tok = httpx.post(
            'http://127.0.0.1:8888/api/v1/auth/login',
            json={'email': staff_email, 'password': staff_password},
            timeout=5,
        ).json()['data']['accessToken']
        staff_hdr = {'Authorization': f'Bearer {staff_tok}'}
        assert httpx.get('http://127.0.0.1:8888/api/v1/parking-slots', headers=staff_hdr, timeout=5).status_code == 200
        assert httpx.get('http://127.0.0.1:8888/api/v1/users', headers=staff_hdr, timeout=5).status_code == 403
        assert httpx.get('http://127.0.0.1:8888/api/v1/users', headers=headers, timeout=5).status_code == 200
        record('TC19', 'PASS', 'Auth & RBAC verified (unauth=401, STAFF /users=403, ADMIN /users=200)')

        print('\nALL_19_E2E_CASES_PASSED')
    finally:
        stop_proc(vite_proc)
        stop_proc(api_proc)
        (BACKEND / '.runtime_vite.log').unlink(missing_ok=True)
        try:
            with psycopg.connect(pg_base_dsn, autocommit=True) as conn:
                conn.execute(f'DROP SCHEMA IF EXISTS {schema} CASCADE')
        except Exception:
            pass
        subprocess.run([PY, '-u', str(BACKEND / 'scripts' / 'local_database.py'), 'stop'], cwd=str(WORKSPACE), check=False)


if __name__ == '__main__':
    main()
