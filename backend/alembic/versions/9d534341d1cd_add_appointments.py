
"""add appointments

Revision ID: 9d534341d1cd
Revises: c25fda5d0eba
Create Date: 2026-12-09 01:22:48.917499

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = "9d534341d1cd"
down_revision: Union[str, Sequence[str], None] = "c25fda5d0eba"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "appointments",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("slot_id", sa.Integer(), nullable=False),
        sa.Column("mentee_user_id", sa.Integer(), nullable=False),
        sa.Column("course_id", sa.Integer(), nullable=False),
        sa.Column(
            "status",
            sa.String(length=20),
            server_default=sa.text("'pending'"),
            nullable=False,
        ),
        sa.Column("request_note", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column("responded_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("cancelled_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("cancelled_by_user_id", sa.Integer(), nullable=True),
        sa.Column("completed_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("completed_by_user_id", sa.Integer(), nullable=True),

        sa.CheckConstraint(
            "status IN ('pending', 'approved', 'rejected', 'cancelled', 'completed')",
            name="ck_appointment_status",
        ),

        sa.ForeignKeyConstraint(
            ["slot_id"],
            ["mentor_availability_slots.id"],
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["mentee_user_id"],
            ["users.id"],
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["course_id"],
            ["courses.id"],
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["cancelled_by_user_id"],
            ["users.id"],
            ondelete="RESTRICT",
        ),
        sa.ForeignKeyConstraint(
            ["completed_by_user_id"],
            ["users.id"],
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_index(
        "ix_appointments_id",
        "appointments",
        ["id"],
        unique=False,
    )

    op.create_index(
        "ix_appointments_slot_id",
        "appointments",
        ["slot_id"],
        unique=False,
    )

    op.create_index(
        "ix_appointments_mentee_user_id",
        "appointments",
        ["mentee_user_id"],
        unique=False,
    )

    op.create_index(
        "ix_appointments_course_id",
        "appointments",
        ["course_id"],
        unique=False,
    )

    op.create_index(
        "uq_appointments_slot_active",
        "appointments",
        ["slot_id"],
        unique=True,
        postgresql_where=sa.text(
            "status IN ('pending', 'approved', 'completed')"
        ),
    )


def downgrade() -> None:
    op.drop_table("appointments")
