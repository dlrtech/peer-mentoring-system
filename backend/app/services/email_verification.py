"""E-posta doğrulama token'ı üretme ve tüketme (Faz 4, UC-1). Sorumlu: Dilara."""

import hashlib
import logging
import os
import secrets
from datetime import datetime, timedelta, timezone
from typing import Optional

from sqlalchemy import select
from sqlalchemy.orm import Session

from app.models import EmailVerificationToken, User
from app.services.email import send_verification_email

logger = logging.getLogger(__name__)

# Aynı kullanıcıya iki doğrulama e-postası arasındaki en kısa süre (saniye).
RESEND_COOLDOWN_SECONDS = 60
# Kullanıcı başına son 24 saatte en fazla bu kadar doğrulama e-postası (kayıttaki dahil).
MAX_EMAILS_PER_DAY = 5
DAILY_WINDOW = timedelta(hours=24)


def _hash(token: str) -> str:
    return hashlib.sha256(token.encode("utf-8")).hexdigest()


def _expire_hours() -> int:
    return int(os.getenv("EMAIL_VERIFICATION_EXPIRE_HOURS", "24"))


def _aware(value: datetime) -> datetime:
    # SQLite saat dilimini saklamaz; PostgreSQL aware döner.
    return value if value.tzinfo else value.replace(tzinfo=timezone.utc)


def seconds_until_resend(db: Session, user: User) -> int:
    """Yeni e-posta için beklenecek saniye; 0 ise hemen gönderilebilir."""
    recent = [
        _aware(created)
        for created in db.scalars(
            select(EmailVerificationToken.created_at)
            .where(EmailVerificationToken.user_id == user.id)
            .order_by(EmailVerificationToken.id.desc())
            .limit(MAX_EMAILS_PER_DAY)
        )
    ]
    if not recent:
        return 0

    now = datetime.now(timezone.utc)
    wait = RESEND_COOLDOWN_SECONDS - (now - recent[0]).total_seconds()

    # Son 24 saatte sınıra ulaşıldıysa, pencereden en eski kayıt düşene kadar bekle.
    if len(recent) >= MAX_EMAILS_PER_DAY:
        wait = max(wait, (recent[-1] + DAILY_WINDOW - now).total_seconds())

    return max(0, int(wait) + (1 if wait % 1 else 0))


def issue_token(db: Session, user: User) -> str:
    """Kullanıcının eski kullanılmamış token'larını geçersiz kılar, yenisini kaydeder."""
    now = datetime.now(timezone.utc)

    for old in db.scalars(
        select(EmailVerificationToken).where(
            EmailVerificationToken.user_id == user.id,
            EmailVerificationToken.used_at.is_(None),
        )
    ):
        old.used_at = now

    token = secrets.token_urlsafe(32)
    db.add(
        EmailVerificationToken(
            user_id=user.id,
            token_hash=_hash(token),
            expires_at=now + timedelta(hours=_expire_hours()),
        )
    )
    db.commit()
    return token


def send_verification(db: Session, user: User) -> None:
    token = issue_token(db, user)
    try:
        send_verification_email(user.email, user.full_name, token)
    except Exception:  # SMTP hatası kaydı/isteği bozmasın; kullanıcı yeniden gönderebilir.
        logger.exception("Doğrulama e-postası gönderilemedi (user_id=%s)", user.id)


def verify_token(db: Session, token: str) -> Optional[User]:
    """Geçerli token'sa kullanıcıyı doğrulanmış yapar ve token'ı tüketir; değilse None."""
    record = db.scalar(
        select(EmailVerificationToken).where(
            EmailVerificationToken.token_hash == _hash(token)
        )
    )
    now = datetime.now(timezone.utc)

    if record is None or record.used_at is not None or _aware(record.expires_at) <= now:
        return None

    user = db.get(User, record.user_id)
    if user is None:
        return None

    record.used_at = now
    user.is_verified = True
    db.commit()
    db.refresh(user)
    return user
