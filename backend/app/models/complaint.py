"""Randevuya bağlı şikâyet kaydı (Faz 4, docs/api-contract.md §22). Sorumlu: Mert.

Şikâyet otomatik ceza üretmez; admin gerekçeli karar verir (Faz 5, UC-7). Karar alanları
denetim kaydıdır (audit log): kim, ne zaman, hangi gerekçeyle. Karar verildikten sonra değişmez.
"""

from sqlalchemy import (
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    String,
    Text,
    UniqueConstraint,
    func,
    text,
)
from sqlalchemy.orm import relationship

from app.database import Base


class Complaint(Base):
    __tablename__ = "complaints"

    __table_args__ = (
        # Aynı kullanıcı aynı randevu için tek şikâyet açabilir (tekrar eden şikâyet yağmuru engellenir).
        UniqueConstraint("appointment_id", "reporter_user_id", name="uq_complaints_appointment_reporter"),
        CheckConstraint(
            "category IN ('harassment', 'inappropriate_content', 'no_show', 'spam', 'other')",
            name="ck_complaint_category",
        ),
        CheckConstraint(
            "status IN ('open', 'resolved', 'dismissed')", name="ck_complaint_status"
        ),
        CheckConstraint("reporter_user_id <> reported_user_id", name="ck_complaint_not_self"),
        # Açık şikâyette üç karar alanı da boş, kapanmış şikâyette üçü de dolu olmalı (yarım karar yok).
        CheckConstraint(
            "(status = 'open' AND decided_by_user_id IS NULL AND decision_reason IS NULL AND decided_at IS NULL)"
            " OR (status <> 'open' AND decided_by_user_id IS NOT NULL AND decision_reason IS NOT NULL"
            " AND decided_at IS NOT NULL)",
            name="ck_complaint_decision",
        ),
    )

    id = Column(Integer, primary_key=True)
    # Ayrı indeks yok: uq_complaints_appointment_reporter bu sütunla başlıyor.
    appointment_id = Column(
        Integer, ForeignKey("appointments.id", ondelete="RESTRICT"), nullable=False
    )
    reporter_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    reported_user_id = Column(
        Integer, ForeignKey("users.id", ondelete="RESTRICT"), nullable=False, index=True
    )
    category = Column(String(30), nullable=False)
    description = Column(Text, nullable=False)
    status = Column(String(20), nullable=False, default="open", server_default=text("'open'"))
    created_at = Column(DateTime(timezone=True), server_default=func.now(), nullable=False)
    decided_by_user_id = Column(Integer, ForeignKey("users.id", ondelete="RESTRICT"), nullable=True)
    decision_reason = Column(Text, nullable=True)
    decided_at = Column(DateTime(timezone=True), nullable=True)

    reporter = relationship("User", foreign_keys=[reporter_user_id])
    reported = relationship("User", foreign_keys=[reported_user_id])
    decided_by = relationship("User", foreign_keys=[decided_by_user_id])
