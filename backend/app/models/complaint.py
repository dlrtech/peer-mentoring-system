"""Randevuya bağlı şikâyet kaydı (Faz 4, docs/api-contract.md §22). Sorumlu: Mert.

Şikâyet otomatik ceza üretmez; admin incelemesi ve gerekçeli karar Faz 5'te eklenir.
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

    reported = relationship("User", foreign_keys=[reported_user_id])
