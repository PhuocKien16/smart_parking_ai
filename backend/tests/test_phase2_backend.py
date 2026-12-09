from concurrent.futures import ThreadPoolExecutor
from datetime import timedelta
from uuid import uuid4

import pytest
from alembic import command
from fastapi.testclient import TestClient
from sqlalchemy import inspect, select, text
from sqlalchemy.exc import IntegrityError

from app.core.database import make_session_factory
from app.core.security import hash_password, issue_token
from app.integrations.vision_adapter import VisionAdapter
from app.main import create_app
from app.models.entities import (
    DeviceState,
    GateEvent,
    ParkingSession,
    ParkingSlot,
    Payment,
    RecognitionLog,
    User,
    Vehicle,
    now,
)
from app.services.seed_service import seed
from tests.conftest import confirm, enter, recognize, state


def test_connection_migration_four_seeded_slots_and_health(client, database, settings):
    engine, cfg = database
    with engine.connect() as conn:
        assert conn.execute(text('SELECT 1')).scalar_one() == 1
    tables = set(inspect(engine).get_table_names())
    assert tables >= {
        'users',
        'roles',
        'vehicles',
        'parking_slots',
        'parking_sessions',
        'recognition_logs',
        'gate_events',
        'payments',
        'pricing_rules',
        'activity_logs',
        'device_states',
        'alembic_version',
    }
    command.upgrade(cfg, 'head')
    command.check(cfg)
    with make_session_factory(engine).begin() as db:
        seed(db, settings)

    health_resp = client.get('/api/v1/health')
    assert health_resp.status_code == 200
    assert health_resp.json()['data']['status'] == 'ok'
    assert health_resp.json()['data']['hardwareOutputEnabled'] is False

    slots_resp = client.get('/api/v1/parking-slots')
    assert slots_resp.status_code == 200
    assert [s['id'] for s in slots_resp.json()['data']] == ['A01', 'A02', 'A03', 'A04']
    assert client.get('/api/v1/parking-slots/A01').json()['data']['sensorId'] == 'IR-S1'
    assert client.get('/api/v1/parking-slots/A05').status_code == 404
    assert client.get('/api/v1/parking-sessions').json()['data'] == []


def test_entry_passage_confirmation_and_orm_relationships(client, database):
    opened = recognize(client, '51A-123.45').json()['data']
    assert opened['ok'] is True
    assert opened['simulated'] is True
    assert client.get('/api/v1/parking-sessions/active').json()['data'] == []

    # Blocked IR-G2 safety beam rejects passage confirmation
    denied = client.post(
        f'/api/v1/simulation/gate-events/{opened["eventId"]}/confirm',
        json={'confirmationKey': str(uuid4())},
    )
    assert denied.status_code == 409
    assert denied.json()['error']['code'] == 'PASSAGE_NOT_CLEAR'

    assert confirm(client, opened['eventId']).status_code == 200
    active_sessions = client.get('/api/v1/parking-sessions/active').json()['data']
    assert len(active_sessions) == 1
    session_id = active_sessions[0]['id']
    assert client.get(f'/api/v1/parking-sessions/{session_id}').json()['data']['slotId'] == 'A01'

    # Sensor occupancy stays independent of assigned parking session
    slot_a01 = client.get('/api/v1/parking-slots/A01').json()['data']
    assert slot_a01['occupied'] is False
    assert slot_a01['activeSessionId'] == session_id

    # Verify SQLAlchemy relationships traverse cleanly
    with make_session_factory(database[0])() as db:
        orm_session = db.get(ParkingSession, session_id)
        assert orm_session is not None
        assert orm_session.vehicle.license_plate == '51A-123.45'
        assert orm_session.slot.id == 'A01'
        assert orm_session.pricing_rule.base_fee_vnd == 5000
        assert len(orm_session.recognition_logs) == 1
        assert orm_session.recognition_logs[0].gate_event.status == 'CONFIRMED'


def test_single_gate_lock_duplicate_active_full_lot_and_exit_without_session(client):
    opened = recognize(client, '51A-123.45').json()['data']
    busy_resp = recognize(client, '30E-684.22')
    assert busy_resp.status_code == 409
    assert busy_resp.json()['error']['code'] == 'GATE_BUSY'

    confirm(client, opened['eventId'])

    dup_resp = recognize(client, '51a12345')
    assert dup_resp.status_code == 200
    assert dup_resp.json()['data']['ok'] is False
    assert dup_resp.json()['data']['code'] == 'DUPLICATE_ACTIVE_SESSION'

    for plate in ('30E-684.22', '51G-889.10', '43A-512.79'):
        enter(client, plate)

    full_resp = recognize(client, '51K-345.67').json()['data']
    assert full_resp['ok'] is False
    assert full_resp['code'] == 'PARKING_FULL'

    no_session_exit = recognize(client, '51K-345.67', direction='EXIT').json()['data']
    assert no_session_exit['ok'] is False
    assert no_session_exit['code'] == 'ACTIVE_SESSION_NOT_FOUND'
    assert len(client.get('/api/v1/parking-sessions/active').json()['data']) == 4


def test_low_confidence_manual_review_and_failed_recognition(client):
    # Complete OCR failure
    failed = recognize(client, forceFail=True).json()['data']
    assert failed['ok'] is False
    assert failed['code'] == 'PLATE_RECOGNITION_FAILED'
    logs = client.get('/api/v1/recognition-logs').json()['data']
    assert logs[0]['status'] == 'FAILED'

    # Low-confidence recognition enters NEEDS_REVIEW and blocks premature confirmation
    review_req = recognize(client, '51G-777.66', simulatedConfidence=0.62).json()['data']
    assert review_req['ok'] is True
    assert review_req['status'] == 'NEEDS_REVIEW'
    assert review_req['needsManualReview'] is True

    premature = client.post(
        f'/api/v1/simulation/gate-events/{review_req["eventId"]}/confirm',
        json={'confirmationKey': str(uuid4())},
    )
    assert premature.status_code == 409
    assert premature.json()['error']['code'] == 'MANUAL_REVIEW_REQUIRED'

    # Operator approves manual review with corrected plate -> transitions to PENDING -> confirm creates session
    approved = client.post(
        f'/api/v1/recognition-logs/{review_req["recognitionId"]}/manual-review',
        json={'decision': 'APPROVE', 'licensePlate': '51G-777.88', 'notes': 'Verified from camera frame'},
    )
    assert approved.status_code == 200
    assert approved.json()['data']['status'] == 'PENDING'
    assert confirm(client, review_req['eventId']).status_code == 200
    active = client.get('/api/v1/parking-sessions/active').json()['data']
    assert len(active) == 1 and active[0]['licensePlate'] == '51G-777.88'


def test_payment_duplication_prevention_dashboard_and_analytics_endpoints(client):
    enter(client, '51A-123.45')
    exit_event = recognize(client, '51A-123.45', direction='EXIT').json()['data']
    conf_key = str(uuid4())
    assert confirm(client, exit_event['eventId'], method='CASH', key=conf_key).status_code == 200

    # Idempotent replay of passage confirmation does not create second payment
    replay = client.post(
        f'/api/v1/simulation/gate-events/{exit_event["eventId"]}/confirm',
        json={'confirmationKey': conf_key, 'paymentMethod': 'CASH'},
    )
    assert replay.status_code == 200
    payments = client.get('/api/v1/payments').json()['data']
    assert len(payments) == 1
    assert payments[0]['status'] == 'PENDING' and payments[0]['amountVnd'] == 5000

    # Idempotent payment settlement
    for _ in range(2):
        assert client.post(f'/api/v1/payments/{payments[0]["id"]}/pay').status_code == 200

    overview = client.get('/api/v1/dashboard/overview?range=day').json()['data']
    assert overview['kpi']['todayEntries'] == 1
    assert overview['kpi']['todayRevenueVnd'] == 5000
    assert overview['kpi']['activeSessionsCount'] == 0

    traffic = client.get('/api/v1/analytics/traffic?range=day').json()['data']
    assert traffic['totalIncoming'] == 1 and traffic['totalOutgoing'] == 1

    revenue = client.get('/api/v1/analytics/revenue?range=day').json()['data']
    assert revenue['todayRevenueVnd'] == 5000
    assert revenue['paidTransactionsCount'] == 1
    assert revenue['byMethodVnd']['CASH'] == 5000

    events = client.get('/api/v1/gate-events').json()['data']
    assert len(events) == 2
    vehicles = client.get('/api/v1/vehicles').json()['data']
    assert client.get(f'/api/v1/vehicles/{vehicles[0]["id"]}').status_code == 200
    assert len(client.get('/api/v1/devices/status').json()['data']) == 8


def test_explicit_demo_data_isolation(client):
    # Create one real operational session
    enter(client, '51A-123.45')
    # Seed explicit demo data (is_demo=True)
    seeded = client.post('/api/v1/simulation/demo-data/seed').json()['data']
    assert seeded['ok'] is True and seeded['createdDemoSessions'] == 1

    all_sessions = client.get('/api/v1/parking-sessions').json()['data']
    real_only = client.get('/api/v1/parking-sessions?excludeDemo=true').json()['data']
    assert len(all_sessions) == 2
    assert len(real_only) == 1 and real_only[0]['licensePlate'] == '51A-123.45'

    # Clearing demo data removes only demo records and leaves operational records untouched
    cleared = client.delete('/api/v1/simulation/demo-data').json()['data']
    assert cleared['ok'] is True
    remaining = client.get('/api/v1/parking-sessions').json()['data']
    assert len(remaining) == 1 and remaining[0]['licensePlate'] == '51A-123.45'


def test_authentication_staff_admin_viewer_rbac_and_legacy_routes(client, database, settings):
    # Wrong password rejected
    assert client.post('/api/v1/auth/login', json={'email': settings.admin_email, 'password': 'wrong'}).status_code == 401

    # Seeded STAFF user can login and perform gate/vehicle operations, but cannot access ADMIN-only endpoints
    staff_login = client.post(
        '/api/v1/auth/login',
        json={'email': settings.staff_email, 'password': settings.staff_password},
    )
    assert staff_login.status_code == 200
    staff_headers = {'Authorization': 'Bearer ' + staff_login.json()['data']['accessToken']}
    assert client.get('/api/v1/auth/me', headers=staff_headers).json()['data']['role'] == 'STAFF'
    assert client.post('/api/v1/vehicles', json={'licensePlate': '51A12345'}, headers=staff_headers).status_code == 201
    assert client.get('/api/v1/users', headers=staff_headers).status_code == 403
    assert client.patch('/api/v1/settings/pricing', json={'baseFeeVnd': 9000, 'hourlyFeeVnd': 5000, 'monthlyFreeExit': True}, headers=staff_headers).status_code == 403

    # VIEWER role is strictly read-only
    with make_session_factory(database[0]).begin() as db:
        viewer = User(
            email='viewer@test.local',
            full_name='Read Only Viewer',
            role='VIEWER',
            password_hash=hash_password('viewer-password-123'),
        )
        db.add(viewer)
        db.flush()
        viewer_token = issue_token(viewer.id, settings.jwt_secret, role='VIEWER')
    viewer_headers = {'Authorization': 'Bearer ' + viewer_token}
    assert client.get('/api/v1/dashboard/overview', headers=viewer_headers).status_code == 200
    assert client.post('/api/v1/vehicles', json={'licensePlate': '30E68422'}, headers=viewer_headers).status_code == 403
    assert client.get('/api/v1/dashboard/overview', headers={'Authorization': ''}).status_code == 401

    # Legacy directionless gate endpoints return 410 upgrade error
    assert client.post('/api/gate/trigger', json={'manual_plate': '51A12345'}).status_code == 410
    assert client.post('/api/gate/scan_now').status_code == 410


def test_sensors_independent_from_sessions_and_live_mode_telemetry(client, database, settings):
    # Unauthenticated ESP32 sync rejected
    assert client.post('/api/esp32/sync', json={'slots': [True] * 4}).status_code == 401
    dev_headers = {'X-Device-Token': settings.device_token}
    sync_resp = client.post('/api/esp32/sync', json={'slots': [True, False, False, False]}, headers=dev_headers)
    assert sync_resp.status_code == 200
    assert sync_resp.json() == {'command': 'NONE', 'message': '', 'hardwareOutputEnabled': False}
    assert client.get('/api/v1/parking-sessions').json()['data'] == []
    assert client.get('/api/v1/parking-slots/A01').json()['data']['occupied'] is True

    # Live mode disables simulation endpoints and requires ESP32 blocked->clear passage confirmation
    settings.simulation_mode = False
    engine = database[0]
    with make_session_factory(engine).begin() as db:
        for d in db.scalars(select(DeviceState)):
            d.is_simulated = False
            d.last_seen = now()
            d.status = 'ONLINE'
        slot_a01 = db.get(ParkingSlot, 'A01')
        slot_a01.occupied = False

    with TestClient(create_app(settings, engine)) as live_client:
        live_client.headers['Authorization'] = client.headers['Authorization']
        assert live_client.post(
            '/api/v1/simulation/parking-slots/A01/toggle-sensor'
        ).status_code == 403

        original_recognize = VisionAdapter.recognize
        VisionAdapter.recognize = lambda self: {'success': True, 'plate': '51A-123.45', 'confidence': 0.98}
        try:
            gate_resp = live_client.post(
                '/api/v1/gate/recognize',
                json={'direction': 'ENTRY', 'requestKey': str(uuid4())},
            )
            assert gate_resp.status_code == 200
            event_id = gate_resp.json()['data']['eventId']
        finally:
            VisionAdapter.recognize = original_recognize

        # Operator HTTP confirmation forbidden in live mode
        assert live_client.post(
            f'/api/v1/gate-events/{event_id}/confirm',
            json={'confirmationKey': str(uuid4())},
        ).status_code == 403

        conf_key = str(uuid4())
        # Must observe safe_blocked=True before passageConfirmed=True
        assert live_client.post(
            '/api/v1/devices/esp32/sync',
            json={'slots': [False] * 4, 'eventId': event_id, 'passageConfirmed': True, 'confirmationKey': conf_key},
            headers=dev_headers,
        ).status_code == 409
        assert live_client.post(
            '/api/v1/devices/esp32/sync',
            json={'slots': [False] * 4, 'eventId': event_id, 'safeBlocked': True},
            headers=dev_headers,
        ).status_code == 200
        assert live_client.post(
            '/api/v1/devices/esp32/sync',
            json={'slots': [False] * 4, 'eventId': event_id, 'safeBlocked': False, 'passageConfirmed': True, 'confirmationKey': conf_key},
            headers=dev_headers,
        ).status_code == 200
        assert len(live_client.get('/api/v1/parking-sessions/active').json()['data']) == 1


@pytest.mark.parametrize('device_id', ['esp32', 'camera_ai', 'ir_slots', 'ir_gate', 'servo_barrier'])
def test_offline_required_device_blocks_gate(client, device_id):
    assert client.patch(f'/api/v1/simulation/devices/{device_id}/status', json={'status': 'OFFLINE'}).status_code == 200
    resp = recognize(client)
    assert resp.status_code == 503
    assert resp.json()['error']['code'] == 'DEVICE_OFFLINE'


def test_stale_heartbeat_marks_device_offline(client, database, settings):
    with make_session_factory(database[0]).begin() as db:
        dev = db.get(DeviceState, 'esp32')
        dev.is_simulated = False
        dev.last_seen = now() - timedelta(seconds=settings.device_timeout_seconds + 2)
    resp = recognize(client)
    assert resp.status_code == 503
    assert resp.json()['error']['code'] == 'DEVICE_OFFLINE'


def test_websocket_handshake_and_realtime_event_broadcast(client):
    token = client.headers['Authorization'][7:]
    with client.websocket_connect('/ws', headers={'origin': 'http://localhost:5174'}) as ws:
        ws.send_json({'token': token})
        initial = ws.receive_json()
        assert initial['type'] == 'invalidate'

        # Triggering a slot sensor mutation immediately broadcasts parking_slot_updated
        assert client.post('/api/v1/simulation/parking-slots/A02/toggle-sensor').status_code == 200
        received_types = {ws.receive_json()['type'], ws.receive_json()['type']}
        assert 'parking_slot_updated' in received_types


@pytest.mark.parametrize('constraint', ['active_vehicle', 'active_slot', 'payment', 'fifth_slot', 'pending_gate'])
def test_relational_constraints_enforced_at_database_level(client, database, constraint):
    if constraint in ('active_vehicle', 'active_slot', 'payment'):
        enter(client)
    if constraint == 'payment':
        ev = recognize(client, direction='EXIT').json()['data']
        confirm(client, ev['eventId'])
    if constraint == 'pending_gate':
        recognize(client)

    with pytest.raises(IntegrityError):
        with make_session_factory(database[0]).begin() as db:
            if constraint.startswith('active_'):
                active = db.scalar(select(ParkingSession))
                vehicle_id = active.vehicle_id
                if constraint == 'active_slot':
                    other = Vehicle(license_plate='30E-684.22')
                    db.add(other)
                    db.flush()
                    vehicle_id = other.id
                db.add(
                    ParkingSession(
                        vehicle_id=vehicle_id,
                        slot_id='A02' if constraint == 'active_vehicle' else active.slot_id,
                        pricing_rule_id=active.pricing_rule_id,
                        entry_confidence=0.99,
                    )
                )
            elif constraint == 'payment':
                existing = db.scalar(select(Payment))
                db.add(Payment(session_id=existing.session_id, amount_vnd=0))
            elif constraint == 'fifth_slot':
                db.add(ParkingSlot(id='A05', sensor_id='IR-S5'))
            else:
                rec = RecognitionLog(direction='ENTRY', confidence=0.99, status='SUCCESS', is_simulated=True)
                db.add(rec)
                db.flush()
                db.add(
                    GateEvent(
                        recognition_id=rec.id,
                        direction='ENTRY',
                        status='PENDING',
                        request_key=str(uuid4()),
                        request_payload={},
                    )
                )
            db.flush()


def test_postgresql_concurrent_single_gate_serialization(client, database):
    if database[0].dialect.name != 'postgresql':
        pytest.skip('Advisory transaction lock concurrency test requires PostgreSQL.')
    with ThreadPoolExecutor(max_workers=2) as pool:
        responses = list(pool.map(lambda p: recognize(client, p), ['51A-123.45', '30E-684.22']))
    assert sorted(r.status_code for r in responses) == [200, 409]
    assert len(state(client)['alprLogs']) == 1


def test_openapi_has_unique_operation_ids_and_no_duplicate_warnings(settings, database):
    import warnings

    app = create_app(settings, database[0])
    with warnings.catch_warnings(record=True) as caught:
        warnings.simplefilter('always')
        schema = app.openapi()

    dup_warnings = [w for w in caught if 'Duplicate Operation ID' in str(w.message)]
    assert dup_warnings == [], f'Unexpected duplicate operation ID warnings: {dup_warnings}'

    op_ids = [
        op['operationId']
        for path_item in schema['paths'].values()
        for method, op in path_item.items()
        if method in {'get', 'post', 'put', 'patch', 'delete'} and isinstance(op, dict) and 'operationId' in op
    ]
    assert len(op_ids) > 0
    assert len(op_ids) == len(set(op_ids)), 'Duplicate operationId found in OpenAPI schema'


def test_reset_admin_password_updates_hash_and_keeps_role(client, database, settings):
    from scripts.reset_admin_password import reset_admin_password

    new_password = 'NewSecureAdminPassword!2026'
    updated_settings = settings.model_copy(update={'admin_password': new_password})
    email, role = reset_admin_password(updated_settings)
    assert email == settings.admin_email.lower()
    assert role == 'ADMIN'

    # Old password rejected, new password accepted
    assert client.post('/api/v1/auth/login', json={'email': settings.admin_email, 'password': settings.admin_password}).status_code == 401
    ok_resp = client.post('/api/v1/auth/login', json={'email': settings.admin_email, 'password': new_password})
    assert ok_resp.status_code == 200
    assert ok_resp.json()['data']['user']['role'] == 'ADMIN'

    # No duplicate admin created
    with make_session_factory(database[0])() as db:
        admins = list(db.scalars(select(User).where(User.email == settings.admin_email.lower())))
        assert len(admins) == 1 and admins[0].role == 'ADMIN'

    # Non-existent email raises clear LookupError
    missing_settings = settings.model_copy(update={'admin_email': 'nonexistent@smartparking.vn'})
    with pytest.raises(LookupError, match='does not exist'):
        reset_admin_password(missing_settings)


def test_settings_validation_error_hides_password_input():
    from pydantic import ValidationError
    from app.core.config import Settings

    secret_probe = 'TooShort1!'
    with pytest.raises(ValidationError) as exc_info:
        Settings(
            _env_file=None,
            database_url='sqlite:///tmp.db',
            jwt_secret='0123456789abcdef0123456789abcdef',
            admin_password=secret_probe,
            device_token='0123456789abcdef01234567',
        )
    assert secret_probe not in str(exc_info.value)

