"""Bildirim oluşturma ve bildirim API servisi (Faz 4, docs/api-contract.md §16). Sorumlu: Yusuf.

Bildirimler, olayı yaratan işlemle aynı transaction içinde eklenir; commit'i çağıran
servis yapar. Böylece işlem geri alınırsa bildirim de oluşmaz.
"""

from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import func, select, update
from sqlalchemy.orm import Session, selectinload

from app.models.notification import Notification
from app.models.user import User
from app.schemas.notification import (
    ActorSummary,
    NotificationListResponse,
    NotificationResponse,
)

NOTIFICATION_NOT_FOUND = "Bildirim bulunamadı."


def add_notification(
    db: Session,
    *,
    recipient_user_id: int,
    actor: User,
    notification_type: str,
    message: str,
    appointment_id: int | None = None,
) -> None:
    # İşlemi yapan kullanıcıya bildirim gönderilmez.
    if recipient_user_id == actor.id:
        return

    db.add(
        Notification(
            recipient_user_id=recipient_user_id,
            actor_user_id=actor.id,
            appointment_id=appointment_id,
            notification_type=notification_type,
            message=message,
        )
    )


# --- Bildirim API'si (docs/api-contract.md §16) ----------------------------------

def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def to_response(notification: Notification) -> NotificationResponse:
    actor = notification.actor
    return NotificationResponse(
        id=notification.id,
        type=notification.notification_type,
        message=notification.message,
        actor=ActorSummary(id=actor.id, full_name=actor.full_name) if actor else None,
        appointment_id=notification.appointment_id,
        is_read=notification.read_at is not None,
        created_at=_as_utc(notification.created_at),
    )


def list_notifications(
    db: Session, user: User, limit: int, offset: int
) -> NotificationListResponse:
    rows = db.scalars(
        select(Notification)
        .where(Notification.recipient_user_id == user.id)
        .options(selectinload(Notification.actor))
        .order_by(Notification.created_at.desc(), Notification.id.desc())
        .offset(offset)
        .limit(limit + 1)
    ).all()
    return NotificationListResponse(
        items=[to_response(item) for item in rows[:limit]],
        limit=limit,
        offset=offset,
        has_more=len(rows) > limit,
    )


def unread_count(db: Session, user: User) -> int:
    return db.scalar(
        select(func.count())
        .select_from(Notification)
        .where(
            Notification.recipient_user_id == user.id,
            Notification.read_at.is_(None),
        )
    )


def mark_read(db: Session, user: User, notification_id: int) -> NotificationResponse:
    notification = db.scalar(
        select(Notification)
        .where(
            Notification.id == notification_id,
            # Başkasının bildirimi de "bulunamadı" döner; var olduğu bilgisi sızmaz.
            Notification.recipient_user_id == user.id,
        )
        .options(selectinload(Notification.actor))
    )
    if notification is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND, detail=NOTIFICATION_NOT_FOUND
        )

    # Tekrarlanabilir: zaten okunmuşsa read_at değişmez.
    if notification.read_at is None:
        notification.read_at = datetime.now(timezone.utc)
        db.commit()
        db.refresh(notification)

    return to_response(notification)


def mark_all_read(db: Session, user: User) -> int:
    result = db.execute(
        update(Notification)
        .where(
            Notification.recipient_user_id == user.id,
            Notification.read_at.is_(None),
        )
        .values(read_at=datetime.now(timezone.utc))
    )
    db.commit()
    return result.rowcount
