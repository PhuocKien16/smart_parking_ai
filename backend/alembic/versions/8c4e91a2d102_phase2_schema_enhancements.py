"""phase2_schema_enhancements"""
from alembic import op
import sqlalchemy as sa


revision = '8c4e91a2d102'
down_revision = '2ff7b0877efa'
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table('roles', recreate='auto') as batch_op:
        batch_op.drop_constraint('ck_role_name', type_='check')
        batch_op.create_check_constraint(
            'ck_role_name',
            "name IN ('ADMIN','STAFF','OPERATOR','VIEWER')",
        )

    for table_name in ('vehicles', 'parking_sessions', 'payments', 'activity_logs'):
        with op.batch_alter_table(table_name) as batch_op:
            batch_op.add_column(
                sa.Column('is_demo', sa.Boolean(), server_default=sa.text('false'), nullable=False)
            )

    with op.batch_alter_table('recognition_logs', recreate='auto') as batch_op:
        batch_op.add_column(sa.Column('reviewed_by', sa.String(length=36), nullable=True))
        batch_op.add_column(sa.Column('reviewed_at', sa.DateTime(timezone=True), nullable=True))
        batch_op.add_column(
            sa.Column('is_demo', sa.Boolean(), server_default=sa.text('false'), nullable=False)
        )
        batch_op.alter_column(
            'status',
            existing_type=sa.String(length=8),
            type_=sa.String(length=16),
            existing_nullable=False,
        )
        batch_op.create_foreign_key(
            'fk_recognition_logs_reviewed_by_users',
            'users',
            ['reviewed_by'],
            ['id'],
        )
        batch_op.drop_constraint('ck_recognition_status', type_='check')
        batch_op.create_check_constraint(
            'ck_recognition_status',
            "status IN ('SUCCESS','FAILED','NEEDS_REVIEW')",
        )

    op.drop_index('uq_pending_gate', table_name='gate_events')
    with op.batch_alter_table('gate_events', recreate='auto') as batch_op:
        batch_op.add_column(
            sa.Column('is_demo', sa.Boolean(), server_default=sa.text('false'), nullable=False)
        )
        batch_op.alter_column(
            'status',
            existing_type=sa.String(length=10),
            type_=sa.String(length=16),
            existing_nullable=False,
        )
        batch_op.drop_constraint('ck_gate_status', type_='check')
        batch_op.create_check_constraint(
            'ck_gate_status',
            "status IN ('PENDING','NEEDS_REVIEW','CONFIRMED','CANCELLED','REJECTED')",
        )

    op.create_index(
        'uq_pending_gate',
        'gate_events',
        ['gate_id'],
        unique=True,
        postgresql_where=sa.text("status IN ('PENDING','NEEDS_REVIEW')"),
        sqlite_where=sa.text("status IN ('PENDING','NEEDS_REVIEW')"),
    )


def downgrade():
    op.drop_index('uq_pending_gate', table_name='gate_events')
    with op.batch_alter_table('gate_events', recreate='auto') as batch_op:
        batch_op.drop_constraint('ck_gate_status', type_='check')
        batch_op.create_check_constraint(
            'ck_gate_status',
            "status IN ('PENDING','CONFIRMED','CANCELLED','REJECTED')",
        )
        batch_op.alter_column(
            'status',
            existing_type=sa.String(length=16),
            type_=sa.String(length=10),
            existing_nullable=False,
        )
        batch_op.drop_column('is_demo')

    op.create_index(
        'uq_pending_gate',
        'gate_events',
        ['gate_id'],
        unique=True,
        postgresql_where=sa.text("status = 'PENDING'"),
        sqlite_where=sa.text("status = 'PENDING'"),
    )

    with op.batch_alter_table('recognition_logs', recreate='auto') as batch_op:
        batch_op.drop_constraint('ck_recognition_status', type_='check')
        batch_op.create_check_constraint(
            'ck_recognition_status',
            "status IN ('SUCCESS','FAILED')",
        )
        batch_op.drop_constraint('fk_recognition_logs_reviewed_by_users', type_='foreignkey')
        batch_op.alter_column(
            'status',
            existing_type=sa.String(length=16),
            type_=sa.String(length=8),
            existing_nullable=False,
        )
        batch_op.drop_column('is_demo')
        batch_op.drop_column('reviewed_at')
        batch_op.drop_column('reviewed_by')

    for table_name in ('activity_logs', 'payments', 'parking_sessions', 'vehicles'):
        with op.batch_alter_table(table_name) as batch_op:
            batch_op.drop_column('is_demo')

    with op.batch_alter_table('roles', recreate='auto') as batch_op:
        batch_op.drop_constraint('ck_role_name', type_='check')
        batch_op.create_check_constraint(
            'ck_role_name',
            "name IN ('ADMIN','OPERATOR','VIEWER')",
        )
