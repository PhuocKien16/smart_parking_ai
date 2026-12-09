import os
from pathlib import Path
from uuid import uuid4

import pytest
from alembic import command
from alembic.config import Config
from fastapi.testclient import TestClient
from sqlalchemy import text
from sqlalchemy.engine import make_url

from app.core.config import Settings
from app.core.database import Base, make_engine, make_session_factory
from app.main import create_app
from app.services.seed_service import seed


@pytest.fixture(scope='session')
def database(tmp_path_factory):
    """Isolated test database fixture.

    - If TEST_DATABASE_URL points to PostgreSQL, creates an isolated schema
      `parking_test_<uuid>` and drops ONLY that schema on teardown, never
      touching operational records in the public schema.
    - Otherwise creates an isolated temporary SQLite file.
    """
    url = os.environ.get('TEST_DATABASE_URL')
    schema = None
    control = None
    if url:
        if not url.startswith('postgresql+psycopg://'):
            raise ValueError('TEST_DATABASE_URL must use postgresql+psycopg://')
        schema = 'parking_test_' + uuid4().hex
        control = make_engine(url)
        with control.begin() as conn:
            conn.execute(text(f'CREATE SCHEMA {schema}'))
        url = (
            make_url(url)
            .update_query_dict({'options': f'-csearch_path={schema}'})
            .render_as_string(hide_password=False)
        )
    else:
        url = 'sqlite:///' + (tmp_path_factory.mktemp('db') / 'test.db').as_posix()

    previous = os.environ.get('DATABASE_URL')
    os.environ['DATABASE_URL'] = url
    cfg = Config(str(Path(__file__).resolve().parents[1] / 'alembic.ini'))
    command.upgrade(cfg, 'head')
    engine = make_engine(url)
    yield engine, cfg
    engine.dispose()
    if schema and control:
        with control.begin() as conn:
            conn.execute(text(f'DROP SCHEMA {schema} CASCADE'))
        control.dispose()
    if previous is None:
        os.environ.pop('DATABASE_URL', None)
    else:
        os.environ['DATABASE_URL'] = previous


@pytest.fixture
def settings(database):
    return Settings(
        _env_file=None,
        database_url=database[0].url.render_as_string(hide_password=False),
        jwt_secret='test-secret-for-tests-only-0123456789ABCDEF',
        admin_password='test-admin-password-123',
        staff_email='staff@smartparking.vn',
        staff_password='test-staff-password-123',
        device_token='test-device-token-for-tests-only-12345',
        simulation_mode=True,
        enable_camera=False,
    )


@pytest.fixture
def client(database, settings):
    engine, _ = database
    with engine.begin() as conn:
        for table in reversed(Base.metadata.sorted_tables):
            conn.execute(table.delete())
    with make_session_factory(engine).begin() as db:
        seed(db, settings)
    app = create_app(settings, engine)
    with TestClient(app) as test_client:
        response = test_client.post(
            '/api/v1/auth/login',
            json={'email': settings.admin_email, 'password': settings.admin_password},
        )
        assert response.status_code == 200, response.text
        test_client.headers['Authorization'] = 'Bearer ' + response.json()['data']['accessToken']
        yield test_client


def state(client: TestClient) -> dict:
    response = client.get('/api/v1/state')
    assert response.status_code == 200, response.text
    return response.json()['data']


def recognize(client: TestClient, plate: str | None = '51A-123.45', direction: str = 'ENTRY', **overrides):
    return client.post(
        '/api/v1/simulation/gate/recognize',
        json={
            'direction': direction,
            'plateInput': plate,
            'requestKey': str(uuid4()),
            **overrides,
        },
    )


def confirm(client: TestClient, event_id: str, method: str = 'CASH', key: str | None = None):
    safety_resp = client.patch(
        f'/api/v1/simulation/gate-events/{event_id}/safety',
        json={'blocked': False},
    )
    assert safety_resp.status_code == 200, safety_resp.text
    return client.post(
        f'/api/v1/simulation/gate-events/{event_id}/confirm',
        json={'confirmationKey': key or str(uuid4()), 'paymentMethod': method},
    )


def enter(client: TestClient, plate: str = '51A-123.45') -> str:
    response = recognize(client, plate)
    assert response.status_code == 200 and response.json()['data']['ok'], response.text
    event_id = response.json()['data']['eventId']
    confirmed = confirm(client, event_id)
    assert confirmed.status_code == 200, confirmed.text
    return event_id
