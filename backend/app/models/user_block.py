"""Kullanıcı engelleme (Faz 4, docs/api-contract.md §21). Sorumlu: Mert."""

from sqlalchemy import (
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import relationship

from app.database import Base


class UserBlock(Base):
    __tablename__ = "user_blocks"

    __table_args__ = (
        UniqueConstraint("blocker_user_id", "blocked_user_id", name="uq_user_blocks_pair"),
        CheckConstraint("blocker_user_id <> blocked_user_id", name="ck_user_blocks_not_self"),
    )

    id = Column(Integer, primary_key=True)
    blocker_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False
    )
    # Ters yöndeki sorgu (beni kim engelledi) için ayrı indeks; çift yönlü kontrol iki yönü de arar.
    blocked_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="CASCADE"), nullable=False, index=True
    )
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)

    blocked = relationship("User", foreign_keys=[blocked_user_id])
