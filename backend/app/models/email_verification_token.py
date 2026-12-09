from sqlalchemy import Column, DateTime, ForeignKey, Integer, String, func

from app.database import Base


class EmailVerificationToken(Base):
    """E-posta doğrulama bağlantısı için tek kullanımlık token (UC-1, Faz 4).

    Düz token yalnızca e-postada gönderilir; veritabanında SHA-256 özeti tutulur.
    """

    __tablename__ = "email_verification_tokens"

    id = Column(Integer, primary_key=True, index=True)
    user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="CASCADE"),
        nullable=False,
        index=True,
    )
    token_hash = Column(String(64), unique=True, nullable=False, index=True)
    expires_at = Column(DateTime(timezone=True), nullable=False)
    used_at = Column(DateTime(timezone=True), nullable=True)
    created_at = Column(
        DateTime(timezone=True), server_default=func.now(), nullable=False
    )
