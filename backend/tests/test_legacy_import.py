import sqlite3

import pytest

from app.core.database import make_session_factory
from app.repositories.parking_repository import ParkingRepository
from app.services.legacy_importer import import_rows, read_legacy
from tests.conftest import state


def create_synthetic_legacy_db(tmp_path, duplicate: bool = False):
    path = tmp_path / 'legacy_parking.db'
    with sqlite3.connect(path) as conn:
        conn.execute(
            'CREATE TABLE parking_logs ('
            'id INTEGER PRIMARY KEY, plate TEXT, assigned_slot TEXT, '
            'entry_time TEXT, exit_time TEXT, status TEXT, fee_vnd INTEGER)'
        )
        conn.execute(
            "INSERT INTO parking_logs VALUES (1, '51a12345', 'A1', '2026-12-01 08:00:00', '2026-12-01 09:00:00', 'OUT', 5000)"
        )
        conn.execute(
            "INSERT INTO parking_logs VALUES (2, '30E68422', 'A2', '2026-12-02 08:00:00', NULL, 'IN', 0)"
        )
        if duplicate:
            conn.execute(
                "INSERT INTO parking_logs VALUES (3, '30E-684.22', 'A3', '2026-12-02 08:05:00', NULL, 'IN', 0)"
            )
    return path


def test_legacy_sqlite_import_read_only_and_idempotent(client, database, settings, tmp_path):
    source = create_synthetic_legacy_db(tmp_path)
    original_bytes = source.read_bytes()
    rows = read_legacy(source)

    for expected_count in (2, 0):
        with make_session_factory(database[0]).begin() as db:
            assert import_rows(ParkingRepository(db), settings, rows) == expected_count

    snap = state(client)
    assert len(snap['sessions']) == 2
    assert snap['payments'][0]['status'] == 'PENDING'
    assert snap['sessions'][0]['entryTime'].endswith('+00:00')
    assert source.read_bytes() == original_bytes


def test_legacy_sqlite_rejects_duplicate_active_plate(tmp_path):
    with pytest.raises(ValueError, match='duplicate active'):
        read_legacy(create_synthetic_legacy_db(tmp_path, duplicate=True))


def test_legacy_sqlite_dry_run_rolls_back(client, database, settings, tmp_path):
    rows = read_legacy(create_synthetic_legacy_db(tmp_path))
    with make_session_factory(database[0])() as db:
        import_rows(ParkingRepository(db), settings, rows)
        db.rollback()
    assert state(client)['sessions'] == []
    assert state(client)['vehicles'] == []
