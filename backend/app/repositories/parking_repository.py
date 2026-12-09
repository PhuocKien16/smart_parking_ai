from sqlalchemy import delete, select, text
from sqlalchemy.orm import Session

from app.models.entities import (
    ActivityLog,
    GateEvent,
    ParkingSession,
    Payment,
    PricingRule,
    RecognitionLog,
    Vehicle,
)


class ParkingRepository:
    def __init__(self, db: Session):
        self.db = db

    def lock_gate(self) -> None:
        """Transaction-scoped PostgreSQL advisory lock serializing single-gate operations."""
        if self.db.bind and self.db.bind.dialect.name == 'postgresql':
            self.db.execute(text('SELECT pg_advisory_xact_lock(8888)'))

    def all(self, model, *criteria):
        stmt = select(model)
        if criteria:
            stmt = stmt.where(*criteria)
        return list(self.db.scalars(stmt))

    def get(self, model, key):
        return self.db.get(model, key)

    def one(self, model, *criteria):
        return self.db.scalar(select(model).where(*criteria))

    def add(self, item):
        self.db.add(item)
        self.db.flush()
        return item

    def pending_gate(self) -> GateEvent | None:
        return self.one(GateEvent, GateEvent.status.in_(('PENDING', 'NEEDS_REVIEW')))

    def active_session(self, vehicle_id: str) -> ParkingSession | None:
        return self.one(
            ParkingSession,
            ParkingSession.vehicle_id == vehicle_id,
            ParkingSession.status == 'ACTIVE',
        )

    def active_sessions(self) -> list[ParkingSession]:
        return self.all(ParkingSession, ParkingSession.status == 'ACTIVE')

    def vehicle(self, plate: str) -> Vehicle | None:
        return self.one(Vehicle, Vehicle.license_plate == plate)

    def pricing(self) -> PricingRule | None:
        return self.one(PricingRule, PricingRule.active.is_(True))

    def delete_demo_records(self) -> dict[str, int]:
        """Remove only explicitly tagged is_demo=True records without touching operational history."""
        counts: dict[str, int] = {}
        for name, model in [
            ('gateEvents', GateEvent),
            ('payments', Payment),
            ('recognitionLogs', RecognitionLog),
            ('parkingSessions', ParkingSession),
            ('activityLogs', ActivityLog),
            ('vehicles', Vehicle),
        ]:
            result = self.db.execute(delete(model).where(model.is_demo.is_(True)))
            counts[name] = int(result.rowcount or 0)
        self.db.flush()
        return counts
