from datetime import datetime, timezone
from uuid import uuid4

from sqlalchemy import (
    Boolean,
    CheckConstraint,
    DateTime,
    Float,
    ForeignKey,
    Index,
    Integer,
    JSON,
    String,
    Text,
    text,
)
from sqlalchemy.orm import Mapped, mapped_column, relationship

from app.core.database import Base


def now() -> datetime:
    return datetime.now(timezone.utc)


def uid() -> str:
    return str(uuid4())


class Role(Base):
    __tablename__ = 'roles'

    name: Mapped[str] = mapped_column(String(16), primary_key=True)

    users: Mapped[list['User']] = relationship(back_populates='role_ref')

    __table_args__ = (
        CheckConstraint("name IN ('ADMIN','STAFF','OPERATOR','VIEWER')", name='ck_role_name'),
    )


class User(Base):
    __tablename__ = 'users'

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    email: Mapped[str] = mapped_column(String(254), unique=True)
    full_name: Mapped[str] = mapped_column(String(120))
    password_hash: Mapped[str] = mapped_column(Text)
    role: Mapped[str] = mapped_column(ForeignKey('roles.name'))
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    last_login_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    role_ref: Mapped['Role'] = relationship(back_populates='users')
    activities: Mapped[list['ActivityLog']] = relationship(back_populates='actor')
    reviewed_recognitions: Mapped[list['RecognitionLog']] = relationship(back_populates='reviewer')

    __table_args__ = (
        CheckConstraint('email = lower(email)', name='ck_user_email_normalized'),
    )


class Vehicle(Base):
    __tablename__ = 'vehicles'

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    license_plate: Mapped[str] = mapped_column(String(16), unique=True)
    owner_name: Mapped[str] = mapped_column(String(120), default='')
    phone: Mapped[str] = mapped_column(String(30), default='')
    vehicle_type: Mapped[str] = mapped_column(String(8), default='CAR')
    ticket_type: Mapped[str] = mapped_column(String(8), default='VISITOR')
    color: Mapped[str] = mapped_column(String(7), default='#334155')
    notes: Mapped[str] = mapped_column(Text, default='')
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text('false'))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

    sessions: Mapped[list['ParkingSession']] = relationship(back_populates='vehicle')
    gate_events: Mapped[list['GateEvent']] = relationship(back_populates='vehicle')

    __table_args__ = (
        CheckConstraint("vehicle_type IN ('CAR','SUV','EV')", name='ck_vehicle_type'),
        CheckConstraint("ticket_type IN ('VISITOR','MONTHLY')", name='ck_ticket_type'),
        CheckConstraint(
            'license_plate = upper(license_plate) AND length(license_plate) BETWEEN 7 AND 12',
            name='ck_plate_normalized',
        ),
    )


class ParkingSlot(Base):
    __tablename__ = 'parking_slots'

    id: Mapped[str] = mapped_column(String(3), primary_key=True)
    sensor_id: Mapped[str] = mapped_column(String(8), unique=True)
    occupied: Mapped[bool] = mapped_column(Boolean, default=False)
    updated_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

    sessions: Mapped[list['ParkingSession']] = relationship(back_populates='slot')
    gate_events: Mapped[list['GateEvent']] = relationship(back_populates='slot')

    __table_args__ = (
        CheckConstraint("id IN ('A01','A02','A03','A04')", name='ck_four_slots'),
    )


class PricingRule(Base):
    __tablename__ = 'pricing_rules'

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    base_fee_vnd: Mapped[int] = mapped_column(Integer, default=5000)
    hourly_fee_vnd: Mapped[int] = mapped_column(Integer, default=5000)
    monthly_free_exit: Mapped[bool] = mapped_column(Boolean, default=True)
    active: Mapped[bool] = mapped_column(Boolean, default=True)
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)

    sessions: Mapped[list['ParkingSession']] = relationship(back_populates='pricing_rule')

    __table_args__ = (
        CheckConstraint('base_fee_vnd >= 0 AND hourly_fee_vnd >= 0', name='ck_pricing_nonnegative'),
        Index(
            'uq_current_pricing',
            'active',
            unique=True,
            postgresql_where=text('active'),
            sqlite_where=text('active = 1'),
        ),
    )


class ParkingSession(Base):
    __tablename__ = 'parking_sessions'

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    vehicle_id: Mapped[str] = mapped_column(ForeignKey('vehicles.id'), index=True)
    slot_id: Mapped[str] = mapped_column(ForeignKey('parking_slots.id'))
    pricing_rule_id: Mapped[str] = mapped_column(ForeignKey('pricing_rules.id'))
    entry_time: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
    exit_time: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)
    status: Mapped[str] = mapped_column(String(10), default='ACTIVE')
    duration_minutes: Mapped[int] = mapped_column(Integer, default=0)
    fee_vnd: Mapped[int] = mapped_column(Integer, default=0)
    entry_confidence: Mapped[float] = mapped_column(Float)
    exit_confidence: Mapped[float | None] = mapped_column(Float)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text('false'))

    vehicle: Mapped['Vehicle'] = relationship(back_populates='sessions')
    slot: Mapped['ParkingSlot'] = relationship(back_populates='sessions')
    pricing_rule: Mapped['PricingRule'] = relationship(back_populates='sessions')
    payment: Mapped['Payment | None'] = relationship(back_populates='session', uselist=False)
    recognition_logs: Mapped[list['RecognitionLog']] = relationship(back_populates='session')
    gate_events: Mapped[list['GateEvent']] = relationship(back_populates='session')

    __table_args__ = (
        CheckConstraint(
            "(status = 'ACTIVE' AND exit_time IS NULL) OR "
            "(status = 'COMPLETED' AND exit_time IS NOT NULL AND exit_time >= entry_time)",
            name='ck_session_lifecycle',
        ),
        CheckConstraint('fee_vnd >= 0 AND duration_minutes >= 0', name='ck_session_nonnegative'),
        CheckConstraint(
            'entry_confidence BETWEEN 0 AND 1 AND (exit_confidence IS NULL OR exit_confidence BETWEEN 0 AND 1)',
            name='ck_session_confidence',
        ),
        Index(
            'uq_active_vehicle',
            'vehicle_id',
            unique=True,
            postgresql_where=text("status = 'ACTIVE'"),
            sqlite_where=text("status = 'ACTIVE'"),
        ),
        Index(
            'uq_active_slot',
            'slot_id',
            unique=True,
            postgresql_where=text("status = 'ACTIVE'"),
            sqlite_where=text("status = 'ACTIVE'"),
        ),
    )


class RecognitionLog(Base):
    __tablename__ = 'recognition_logs'

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    license_plate: Mapped[str | None] = mapped_column(String(16))
    direction: Mapped[str] = mapped_column(String(5))
    confidence: Mapped[float] = mapped_column(Float)
    processing_ms: Mapped[int] = mapped_column(Integer, default=0)
    status: Mapped[str] = mapped_column(String(16))
    error_reason: Mapped[str | None] = mapped_column(Text)
    session_id: Mapped[str | None] = mapped_column(ForeignKey('parking_sessions.id'))
    reviewed_by: Mapped[str | None] = mapped_column(ForeignKey('users.id'))
    reviewed_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    is_simulated: Mapped[bool] = mapped_column(Boolean)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text('false'))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)

    session: Mapped['ParkingSession | None'] = relationship(back_populates='recognition_logs')
    reviewer: Mapped['User | None'] = relationship(back_populates='reviewed_recognitions')
    gate_event: Mapped['GateEvent | None'] = relationship(back_populates='recognition', uselist=False)

    __table_args__ = (
        CheckConstraint("direction IN ('ENTRY','EXIT')", name='ck_recognition_direction'),
        CheckConstraint("status IN ('SUCCESS','FAILED','NEEDS_REVIEW')", name='ck_recognition_status'),
        CheckConstraint('confidence BETWEEN 0 AND 1 AND processing_ms >= 0', name='ck_recognition_metrics'),
    )


class GateEvent(Base):
    __tablename__ = 'gate_events'

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    gate_id: Mapped[int] = mapped_column(Integer, default=1)
    recognition_id: Mapped[str] = mapped_column(ForeignKey('recognition_logs.id'), unique=True)
    vehicle_id: Mapped[str | None] = mapped_column(ForeignKey('vehicles.id'))
    slot_id: Mapped[str | None] = mapped_column(ForeignKey('parking_slots.id'))
    session_id: Mapped[str | None] = mapped_column(ForeignKey('parking_sessions.id'))
    direction: Mapped[str] = mapped_column(String(5))
    status: Mapped[str] = mapped_column(String(16))
    result_code: Mapped[str | None] = mapped_column(String(40))
    result_message: Mapped[str] = mapped_column(Text, default='')
    safety_blocked: Mapped[bool] = mapped_column(Boolean, default=False)
    passage_seen: Mapped[bool] = mapped_column(Boolean, default=False)
    request_key: Mapped[str] = mapped_column(String(80), unique=True)
    request_payload: Mapped[dict] = mapped_column(JSON)
    confirmation_key: Mapped[str | None] = mapped_column(String(80), unique=True)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text('false'))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)
    finished_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))

    recognition: Mapped['RecognitionLog'] = relationship(back_populates='gate_event')
    vehicle: Mapped['Vehicle | None'] = relationship(back_populates='gate_events')
    slot: Mapped['ParkingSlot | None'] = relationship(back_populates='gate_events')
    session: Mapped['ParkingSession | None'] = relationship(back_populates='gate_events')

    __table_args__ = (
        CheckConstraint('gate_id = 1', name='ck_single_gate'),
        CheckConstraint("direction IN ('ENTRY','EXIT')", name='ck_gate_direction'),
        CheckConstraint(
            "status IN ('PENDING','NEEDS_REVIEW','CONFIRMED','CANCELLED','REJECTED')",
            name='ck_gate_status',
        ),
        Index(
            'uq_pending_gate',
            'gate_id',
            unique=True,
            postgresql_where=text("status IN ('PENDING','NEEDS_REVIEW')"),
            sqlite_where=text("status IN ('PENDING','NEEDS_REVIEW')"),
        ),
    )


class Payment(Base):
    __tablename__ = 'payments'

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    session_id: Mapped[str] = mapped_column(ForeignKey('parking_sessions.id'), unique=True)
    amount_vnd: Mapped[int] = mapped_column(Integer)
    method: Mapped[str] = mapped_column(String(16), default='CASH')
    status: Mapped[str] = mapped_column(String(8), default='PENDING')
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text('false'))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now)
    paid_at: Mapped[datetime | None] = mapped_column(DateTime(timezone=True), index=True)

    session: Mapped['ParkingSession'] = relationship(back_populates='payment')

    __table_args__ = (
        CheckConstraint('amount_vnd >= 0', name='ck_payment_nonnegative'),
        CheckConstraint("method IN ('SIMULATED_QR','CASH','MONTHLY_PASS')", name='ck_payment_method'),
        CheckConstraint(
            "(status = 'PENDING' AND paid_at IS NULL) OR (status = 'PAID' AND paid_at IS NOT NULL)",
            name='ck_payment_lifecycle',
        ),
    )


class ActivityLog(Base):
    __tablename__ = 'activity_logs'

    id: Mapped[str] = mapped_column(String(36), primary_key=True, default=uid)
    actor_id: Mapped[str | None] = mapped_column(ForeignKey('users.id'))
    type: Mapped[str] = mapped_column(String(40))
    title: Mapped[str] = mapped_column(String(160))
    description: Mapped[str] = mapped_column(Text)
    status: Mapped[str] = mapped_column(String(8), default='INFO')
    details: Mapped[dict] = mapped_column(JSON, default=dict)
    is_demo: Mapped[bool] = mapped_column(Boolean, default=False, server_default=text('false'))
    created_at: Mapped[datetime] = mapped_column(DateTime(timezone=True), default=now, index=True)

    actor: Mapped['User | None'] = relationship(back_populates='activities')


class DeviceState(Base):
    __tablename__ = 'device_states'

    id: Mapped[str] = mapped_column(String(20), primary_key=True)
    name: Mapped[str] = mapped_column(String(80))
    category: Mapped[str] = mapped_column(String(16))
    status: Mapped[str] = mapped_column(String(8), default='OFFLINE')
    detail: Mapped[str] = mapped_column(Text, default='')
    endpoint: Mapped[str] = mapped_column(String(120), default='')
    required_for_gate: Mapped[bool] = mapped_column(Boolean, default=False)
    last_seen: Mapped[datetime | None] = mapped_column(DateTime(timezone=True))
    is_simulated: Mapped[bool] = mapped_column(Boolean, default=True)

    __table_args__ = (
        CheckConstraint("status IN ('ONLINE','OFFLINE','WARNING')", name='ck_device_status'),
        CheckConstraint(
            "id IN ('esp32','camera_ai','ir_slots','ir_gate','servo_barrier','lcd_1602','backend_api','websocket')",
            name='ck_device_id',
        ),
    )
