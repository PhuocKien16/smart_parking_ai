"""Read-only SQLite legacy importer (ai_server/parking.db -> PostgreSQL smart_parking_ai).

Never modifies or overwrites the source SQLite database. Runs as a dry-run by default
unless --apply is explicitly provided.
"""
import argparse
from datetime import datetime
import math
from pathlib import Path
import sqlite3
from uuid import NAMESPACE_URL, uuid5
from zoneinfo import ZoneInfo

from app.core.config import get_settings
from app.core.database import make_engine, make_session_factory
from app.models.entities import ParkingSession, Payment, Vehicle
from app.repositories.parking_repository import ParkingRepository
from app.schemas.parking import normalize_plate
from app.services.parking_service import ParkingService
from app.services.serializers import utc


def read_legacy(source: str | Path) -> list[dict]:
    source_path = Path(source).resolve(strict=True)
    with sqlite3.connect(source_path.as_uri() + '?mode=ro', uri=True) as conn:
        conn.row_factory = sqlite3.Row
        rows = [dict(row) for row in conn.execute('SELECT * FROM parking_logs ORDER BY id')]

    parsed: list[dict] = []
    active_plates: set[str] = set()
    active_slots: set[str] = set()

    for row in rows:
        plate = normalize_plate(row['plate'])
        raw_slot = str(row['assigned_slot']).upper()
        slot_id = {'A1': 'A01', 'A2': 'A02', 'A3': 'A03', 'A4': 'A04'}.get(raw_slot, raw_slot)
        if slot_id not in ('A01', 'A02', 'A03', 'A04') or row['status'] not in ('IN', 'OUT'):
            raise ValueError(f'Legacy row {row["id"]}: invalid slot/status.')

        def parse_timestamp(value):
            if not value:
                return None
            parsed_time = datetime.fromisoformat(value)
            if parsed_time.tzinfo is None:
                parsed_time = parsed_time.replace(tzinfo=ZoneInfo('Asia/Ho_Chi_Minh'))
            return utc(parsed_time)

        entry = parse_timestamp(row['entry_time'])
        exit_time = parse_timestamp(row['exit_time'])
        fee = int(row['fee_vnd'] or 0)
        if (
            not entry
            or fee < 0
            or (row['status'] == 'IN' and exit_time)
            or (row['status'] == 'OUT' and (not exit_time or exit_time < entry))
        ):
            raise ValueError(f'Legacy row {row["id"]}: invalid timestamps or fee.')

        if row['status'] == 'IN':
            if plate in active_plates or slot_id in active_slots:
                raise ValueError(f'Legacy row {row["id"]}: duplicate active plate or slot.')
            active_plates.add(plate)
            active_slots.add(slot_id)

        parsed.append({
            'source_id': row['id'],
            'plate': plate,
            'slot_id': slot_id,
            'entry_time': entry,
            'exit_time': exit_time,
            'fee_vnd': fee,
            'status': 'ACTIVE' if row['status'] == 'IN' else 'COMPLETED',
        })
    return parsed


def import_rows(repo: ParkingRepository, settings, rows: list[dict], source_key: str = 'parking_logs_v1') -> int:
    repo.lock_gate()
    if repo.pending_gate():
        raise ValueError('Cannot import legacy data while a gate transaction is pending.')
    pricing = repo.pricing()
    if not pricing:
        raise ValueError('Seed pricing_rules before importing legacy data.')

    inserted = 0
    for row in rows:
        session_id = str(uuid5(NAMESPACE_URL, f'smartparking:legacy:{source_key}:{row["source_id"]}'))
        if repo.get(ParkingSession, session_id):
            continue
        vehicle = repo.vehicle(row['plate']) or repo.add(Vehicle(license_plate=row['plate']))
        duration = (
            max(1, math.ceil((row['exit_time'] - row['entry_time']).total_seconds() / 60))
            if row['exit_time']
            else 0
        )
        session = repo.add(
            ParkingSession(
                id=session_id,
                vehicle_id=vehicle.id,
                slot_id=row['slot_id'],
                pricing_rule_id=pricing.id,
                entry_time=row['entry_time'],
                exit_time=row['exit_time'],
                status=row['status'],
                fee_vnd=row['fee_vnd'],
                duration_minutes=duration,
                entry_confidence=0.0,
            )
        )
        if row['status'] == 'COMPLETED':
            repo.add(
                Payment(
                    session_id=session.id,
                    amount_vnd=session.fee_vnd,
                    method='CASH',
                    status='PENDING',
                )
            )
        inserted += 1

    ParkingService(repo, settings).log(
        'LEGACY_IMPORTED',
        f'Imported {inserted} legacy sessions from SQLite',
        sourceKey=source_key,
    )
    return inserted


def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument('source', help='Path to legacy SQLite database (e.g. ../ai_server/parking.db)')
    parser.add_argument('--apply', action='store_true', help='Commit imported rows; defaults to dry-run rollback.')
    parser.add_argument('--source-key', default='parking_logs_v1')
    args = parser.parse_args()

    rows = read_legacy(args.source)
    settings = get_settings()
    engine = make_engine(settings.database_url)
    with make_session_factory(engine)() as db:
        try:
            inserted = import_rows(ParkingRepository(db), settings, rows, args.source_key)
            if args.apply:
                db.commit()
            else:
                db.rollback()
        except Exception:
            db.rollback()
            raise
    engine.dispose()
    print(f'{"Applied" if args.apply else "Dry run (rolled back)"}: {inserted} new sessions.')


if __name__ == '__main__':
    main()
