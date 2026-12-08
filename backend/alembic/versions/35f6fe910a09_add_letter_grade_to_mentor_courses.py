"""add letter grade to mentor courses

Revision ID: 35f6fe910a09
Revises: a1f3c5d7e9b2
Create Date: 2026-12-08 17:09:02.343224

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = '35f6fe910a09'
down_revision: Union[str, Sequence[str], None] = 'a1f3c5d7e9b2'
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    """Upgrade schema."""
    op.add_column(
        'mentor_courses',
        sa.Column('letter_grade', sa.String(length=2), nullable=True)
    )
    op.create_check_constraint(
        'ck_mentor_course_letter_grade',
        'mentor_courses',
        "letter_grade IS NULL OR letter_grade IN ('AA','BA','BB','CB','CC')"
    )


def downgrade() -> None:
    """Downgrade schema."""
    op.drop_constraint(
        'ck_mentor_course_letter_grade',
        'mentor_courses',
        type_='check'
    )
    op.drop_column('mentor_courses', 'letter_grade')
