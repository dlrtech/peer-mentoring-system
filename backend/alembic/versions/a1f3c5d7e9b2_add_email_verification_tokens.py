"""Add email verification tokens

Revision ID: a1f3c5d7e9b2
Revises: 64c9b382985b
Create Date: 2026-12-06 12:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


revision: str = 'a1f3c5d7e9b2'
down_revision: Union[str, Sequence[str], None] = '64c9b382985b'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        'email_verification_tokens',
        sa.Column('id', sa.Integer(), nullable=False),
        sa.Column('user_id', sa.Integer(), nullable=False),
        sa.Column('token_hash', sa.String(length=64), nullable=False),
        sa.Column('expires_at', sa.DateTime(timezone=True), nullable=False),
        sa.Column('used_at', sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            'created_at',
            sa.DateTime(timezone=True),
            server_default=sa.text('now()'),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(['user_id'], ['users.id'], ondelete='CASCADE'),
        sa.PrimaryKeyConstraint('id'),
    )
    op.create_index(
        op.f('ix_email_verification_tokens_id'),
        'email_verification_tokens', ['id'], unique=False,
    )
    op.create_index(
        op.f('ix_email_verification_tokens_user_id'),
        'email_verification_tokens', ['user_id'], unique=False,
    )
    op.create_index(
        op.f('ix_email_verification_tokens_token_hash'),
        'email_verification_tokens', ['token_hash'], unique=True,
    )


def downgrade() -> None:
    op.drop_index(
        op.f('ix_email_verification_tokens_token_hash'),
        table_name='email_verification_tokens',
    )
    op.drop_index(
        op.f('ix_email_verification_tokens_user_id'),
        table_name='email_verification_tokens',
    )
    op.drop_index(
        op.f('ix_email_verification_tokens_id'),
        table_name='email_verification_tokens',
    )
    op.drop_table('email_verification_tokens')
