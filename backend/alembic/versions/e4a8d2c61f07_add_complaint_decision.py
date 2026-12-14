"""add complaint decision (admin audit fields)

Revision ID: e4a8d2c61f07
Revises: b7e2c4a91d3f
Create Date: 2026-12-12 18:00:00

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = 'e4a8d2c61f07'
down_revision: Union[str, Sequence[str], None] = 'b7e2c4a91d3f'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column('complaints', sa.Column('decided_by_user_id', sa.Integer(), nullable=True))
    op.add_column('complaints', sa.Column('decision_reason', sa.Text(), nullable=True))
    op.add_column('complaints', sa.Column('decided_at', sa.DateTime(timezone=True), nullable=True))
    op.create_foreign_key(
        'fk_complaints_decided_by_user_id_users', 'complaints', 'users',
        ['decided_by_user_id'], ['id'], ondelete='RESTRICT',
    )
    op.create_check_constraint(
        'ck_complaint_decision', 'complaints',
        "(status = 'open' AND decided_by_user_id IS NULL AND decision_reason IS NULL AND decided_at IS NULL)"
        " OR (status <> 'open' AND decided_by_user_id IS NOT NULL AND decision_reason IS NOT NULL"
        " AND decided_at IS NOT NULL)",
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_constraint('ck_complaint_decision', 'complaints', type_='check')
    op.drop_constraint('fk_complaints_decided_by_user_id_users', 'complaints', type_='foreignkey')
    op.drop_column('complaints', 'decided_at')
    op.drop_column('complaints', 'decision_reason')
    op.drop_column('complaints', 'decided_by_user_id')
