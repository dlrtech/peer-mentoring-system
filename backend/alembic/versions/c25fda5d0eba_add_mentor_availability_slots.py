
"""add mentor availability slots

Revision ID: c25fda5d0eba
Revises: 35f6fe910a09
Create Date: 2026-12-09 01:06:25.866416

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import ExcludeConstraint


# revision identifiers, used by Alembic.
revision: str = "c25fda5d0eba"
down_revision: Union[str, Sequence[str], None] = "35f6fe910a09"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""

    # GIST üzerinde integer eşitlik operatörünü destekler.
    op.execute("CREATE EXTENSION IF NOT EXISTS btree_gist")

    op.create_table(
        "mentor_availability_slots",
        sa.Column("id", sa.Integer(), nullable=False),
        sa.Column("mentor_user_id", sa.Integer(), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column(
            "is_active",
            sa.Boolean(),
            server_default=sa.text("true"),
            nullable=False,
        ),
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
        sa.CheckConstraint(
            "ends_at > starts_at",
            name="ck_mentor_availability_slot_valid_range",
        ),
        sa.ForeignKeyConstraint(
            ["mentor_user_id"],
            ["users.id"],
            ondelete="RESTRICT",
        ),
        sa.PrimaryKeyConstraint("id"),
        ExcludeConstraint(
            ("mentor_user_id", "="),
            (
                sa.text("tstzrange(starts_at, ends_at, '[)')"),
                "&&",
            ),
            where=sa.text("is_active = true"),
            using="gist",
            name="ex_mentor_availability_slot_no_overlap",
        ),
    )

    op.create_index(
        "ix_mentor_availability_slots_id",
        "mentor_availability_slots",
        ["id"],
        unique=False,
    )

    op.create_index(
        "ix_mentor_availability_slots_mentor_starts_at",
        "mentor_availability_slots",
        ["mentor_user_id", "starts_at"],
        unique=False,
    )


def downgrade() -> None:
    """Downgrade schema."""

    op.drop_table("mentor_availability_slots")

    # btree_gist başka tablolar tarafından da kullanılabilir.
    # Bu nedenle extension burada kaldırılmaz.
