"""initial_schema"""
from alembic import op
import sqlalchemy as sa


revision = '2ff7b0877efa'
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        'device_states',
        sa.Column('id', sa.String(length=20), nullable=False),
        sa.Column('name', sa.String(length=80), nullable=False),
        sa.Column('category', sa.String(length=16), nullable=False),
        sa.Column('status', sa.String(length=8), nullable=False),
        sa.Column('detail', sa.Text(), nullable=False),
        sa.Column('endpoint', sa.String(length=120), nullable=False),
        sa.Column('required_for_gate', sa.Boolean(), nullable=False),
        sa.Column('last_seen', sa.DateTime(timezone=True), nullable=True),
        sa.Column('is_simulated', sa.Boolean(), nullable=False),
        sa.CheckConstraint(
            "id IN ('esp32','camera_ai','ir_slots','ir_gate','servo_barrier','lcd_1602','backend_api','websocket')",
            name='ck_device_id',
        ),
        sa.CheckConstraint("status IN ('ONLINE','OFFLINE','WARNING')", name='ck_device_status'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_table(
        'parking_slots',
        sa.Column('id', sa.String(length=3), nullable=False),
        sa.Column('sensor_id', sa.String(length=8), nullable=False),
        sa.Column('occupied', sa.Boolean(), nullable=False),
        sa.Column('updated_at', sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("id IN ('A01','A02','A03','A04')", name='ck_four_slots'),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('sensor_id'),
    )
    op.create_table(
        'pricing_rules',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('base_fee_vnd', sa.Integer(), nullable=False),
        sa.Column('hourly_fee_vnd', sa.Integer(), nullable=False),
        sa.Column('monthly_free_exit', sa.Boolean(), nullable=False),
        sa.Column('active', sa.Boolean(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint('base_fee_vnd >= 0 AND hourly_fee_vnd >= 0', name='ck_pricing_nonnegative'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(
        'uq_current_pricing',
        'pricing_rules',
        ['active'],
        unique=True,
        postgresql_where=sa.text('active'),
        sqlite_where=sa.text('active = 1'),
    )
    op.create_table(
        'roles',
        sa.Column('name', sa.String(length=16), nullable=False),
        sa.CheckConstraint("name IN ('ADMIN','OPERATOR','VIEWER')", name='ck_role_name'),
        sa.PrimaryKeyConstraint('name'),
    )
    op.create_table(
        'vehicles',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('license_plate', sa.String(length=16), nullable=False),
        sa.Column('owner_name', sa.String(length=120), nullable=False),
        sa.Column('phone', sa.String(length=30), nullable=False),
        sa.Column('vehicle_type', sa.String(length=8), nullable=False),
        sa.Column('ticket_type', sa.String(length=8), nullable=False),
        sa.Column('color', sa.String(length=7), nullable=False),
        sa.Column('notes', sa.Text(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("ticket_type IN ('VISITOR','MONTHLY')", name='ck_ticket_type'),
        sa.CheckConstraint("vehicle_type IN ('CAR','SUV','EV')", name='ck_vehicle_type'),
        sa.CheckConstraint(
            'license_plate = upper(license_plate) AND length(license_plate) BETWEEN 7 AND 12',
            name='ck_plate_normalized',
        ),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('license_plate'),
    )
    op.create_table(
        'parking_sessions',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('vehicle_id', sa.String(length=36), nullable=False),
        sa.Column('slot_id', sa.String(length=3), nullable=False),
        sa.Column('pricing_rule_id', sa.String(length=36), nullable=False),
        sa.Column('entry_time', sa.DateTime(timezone=True), nullable=False),
        sa.Column('exit_time', sa.DateTime(timezone=True), nullable=True),
        sa.Column('status', sa.String(length=10), nullable=False),
        sa.Column('duration_minutes', sa.Integer(), nullable=False),
        sa.Column('fee_vnd', sa.Integer(), nullable=False),
        sa.Column('entry_confidence', sa.Float(), nullable=False),
        sa.Column('exit_confidence', sa.Float(), nullable=True),
        sa.CheckConstraint(
            "(status = 'ACTIVE' AND exit_time IS NULL) OR "
            "(status = 'COMPLETED' AND exit_time IS NOT NULL AND exit_time >= entry_time)",
            name='ck_session_lifecycle',
        ),
        sa.CheckConstraint(
            'entry_confidence BETWEEN 0 AND 1 AND (exit_confidence IS NULL OR exit_confidence BETWEEN 0 AND 1)',
            name='ck_session_confidence',
        ),
        sa.CheckConstraint('fee_vnd >= 0 AND duration_minutes >= 0', name='ck_session_nonnegative'),
        sa.ForeignKeyConstraint(['pricing_rule_id'], ['pricing_rules.id']),
        sa.ForeignKeyConstraint(['slot_id'], ['parking_slots.id']),
        sa.ForeignKeyConstraint(['vehicle_id'], ['vehicles.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_parking_sessions_entry_time'), 'parking_sessions', ['entry_time'], unique=False)
    op.create_index(op.f('ix_parking_sessions_exit_time'), 'parking_sessions', ['exit_time'], unique=False)
    op.create_index(op.f('ix_parking_sessions_vehicle_id'), 'parking_sessions', ['vehicle_id'], unique=False)
    op.create_index(
        'uq_active_slot',
        'parking_sessions',
        ['slot_id'],
        unique=True,
        postgresql_where=sa.text("status = 'ACTIVE'"),
        sqlite_where=sa.text("status = 'ACTIVE'"),
    )
    op.create_index(
        'uq_active_vehicle',
        'parking_sessions',
        ['vehicle_id'],
        unique=True,
        postgresql_where=sa.text("status = 'ACTIVE'"),
        sqlite_where=sa.text("status = 'ACTIVE'"),
    )
    op.create_table(
        'users',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('email', sa.String(length=254), nullable=False),
        sa.Column('full_name', sa.String(length=120), nullable=False),
        sa.Column('password_hash', sa.Text(), nullable=False),
        sa.Column('role', sa.String(length=16), nullable=False),
        sa.Column('active', sa.Boolean(), nullable=False),
        sa.Column('last_login_at', sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint('email = lower(email)', name='ck_user_email_normalized'),
        sa.ForeignKeyConstraint(['role'], ['roles.name']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('email'),
    )
    op.create_table(
        'activity_logs',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('actor_id', sa.String(length=36), nullable=True),
        sa.Column('type', sa.String(length=40), nullable=False),
        sa.Column('title', sa.String(length=160), nullable=False),
        sa.Column('description', sa.Text(), nullable=False),
        sa.Column('status', sa.String(length=8), nullable=False),
        sa.Column('details', sa.JSON(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(['actor_id'], ['users.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_activity_logs_created_at'), 'activity_logs', ['created_at'], unique=False)
    op.create_table(
        'payments',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('session_id', sa.String(length=36), nullable=False),
        sa.Column('amount_vnd', sa.Integer(), nullable=False),
        sa.Column('method', sa.String(length=16), nullable=False),
        sa.Column('status', sa.String(length=8), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('paid_at', sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint(
            "(status = 'PENDING' AND paid_at IS NULL) OR (status = 'PAID' AND paid_at IS NOT NULL)",
            name='ck_payment_lifecycle',
        ),
        sa.CheckConstraint("method IN ('SIMULATED_QR','CASH','MONTHLY_PASS')", name='ck_payment_method'),
        sa.CheckConstraint('amount_vnd >= 0', name='ck_payment_nonnegative'),
        sa.ForeignKeyConstraint(['session_id'], ['parking_sessions.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('session_id'),
    )
    op.create_index(op.f('ix_payments_paid_at'), 'payments', ['paid_at'], unique=False)
    op.create_table(
        'recognition_logs',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('license_plate', sa.String(length=16), nullable=True),
        sa.Column('direction', sa.String(length=5), nullable=False),
        sa.Column('confidence', sa.Float(), nullable=False),
        sa.Column('processing_ms', sa.Integer(), nullable=False),
        sa.Column('status', sa.String(length=8), nullable=False),
        sa.Column('error_reason', sa.Text(), nullable=True),
        sa.Column('session_id', sa.String(length=36), nullable=True),
        sa.Column('is_simulated', sa.Boolean(), nullable=False),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.CheckConstraint("direction IN ('ENTRY','EXIT')", name='ck_recognition_direction'),
        sa.CheckConstraint("status IN ('SUCCESS','FAILED')", name='ck_recognition_status'),
        sa.CheckConstraint('confidence BETWEEN 0 AND 1 AND processing_ms >= 0', name='ck_recognition_metrics'),
        sa.ForeignKeyConstraint(['session_id'], ['parking_sessions.id']),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(op.f('ix_recognition_logs_created_at'), 'recognition_logs', ['created_at'], unique=False)
    op.create_table(
        'gate_events',
        sa.Column('id', sa.String(length=36), nullable=False),
        sa.Column('gate_id', sa.Integer(), nullable=False),
        sa.Column('recognition_id', sa.String(length=36), nullable=False),
        sa.Column('vehicle_id', sa.String(length=36), nullable=True),
        sa.Column('slot_id', sa.String(length=3), nullable=True),
        sa.Column('session_id', sa.String(length=36), nullable=True),
        sa.Column('direction', sa.String(length=5), nullable=False),
        sa.Column('status', sa.String(length=10), nullable=False),
        sa.Column('result_code', sa.String(length=40), nullable=True),
        sa.Column('result_message', sa.Text(), nullable=False),
        sa.Column('safety_blocked', sa.Boolean(), nullable=False),
        sa.Column('passage_seen', sa.Boolean(), nullable=False),
        sa.Column('request_key', sa.String(length=80), nullable=False),
        sa.Column('request_payload', sa.JSON(), nullable=False),
        sa.Column('confirmation_key', sa.String(length=80), nullable=True),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('finished_at', sa.DateTime(timezone=True), nullable=True),
        sa.CheckConstraint("direction IN ('ENTRY','EXIT')", name='ck_gate_direction'),
        sa.CheckConstraint("status IN ('PENDING','CONFIRMED','CANCELLED','REJECTED')", name='ck_gate_status'),
        sa.CheckConstraint('gate_id = 1', name='ck_single_gate'),
        sa.ForeignKeyConstraint(['recognition_id'], ['recognition_logs.id']),
        sa.ForeignKeyConstraint(['session_id'], ['parking_sessions.id']),
        sa.ForeignKeyConstraint(['slot_id'], ['parking_slots.id']),
        sa.ForeignKeyConstraint(['vehicle_id'], ['vehicles.id']),
        sa.PrimaryKeyConstraint('id'),
        sa.UniqueConstraint('confirmation_key'),
        sa.UniqueConstraint('recognition_id'),
        sa.UniqueConstraint('request_key'),
    )
    op.create_index(op.f('ix_gate_events_created_at'), 'gate_events', ['created_at'], unique=False)
    op.create_index(
        'uq_pending_gate',
        'gate_events',
        ['gate_id'],
        unique=True,
        postgresql_where=sa.text("status = 'PENDING'"),
        sqlite_where=sa.text("status = 'PENDING'"),
    )


def downgrade():
    op.drop_index('uq_pending_gate', table_name='gate_events')
    op.drop_index(op.f('ix_gate_events_created_at'), table_name='gate_events')
    op.drop_table('gate_events')
    op.drop_index(op.f('ix_recognition_logs_created_at'), table_name='recognition_logs')
    op.drop_table('recognition_logs')
    op.drop_index(op.f('ix_payments_paid_at'), table_name='payments')
    op.drop_table('payments')
    op.drop_index(op.f('ix_activity_logs_created_at'), table_name='activity_logs')
    op.drop_table('activity_logs')
    op.drop_table('users')
    op.drop_index('uq_active_vehicle', table_name='parking_sessions')
    op.drop_index('uq_active_slot', table_name='parking_sessions')
    op.drop_index(op.f('ix_parking_sessions_vehicle_id'), table_name='parking_sessions')
    op.drop_index(op.f('ix_parking_sessions_exit_time'), table_name='parking_sessions')
    op.drop_index(op.f('ix_parking_sessions_entry_time'), table_name='parking_sessions')
    op.drop_table('parking_sessions')
    op.drop_table('vehicles')
    op.drop_table('roles')
    op.drop_index('uq_current_pricing', table_name='pricing_rules')
    op.drop_table('pricing_rules')
    op.drop_table('parking_slots')
    op.drop_table('device_states')
