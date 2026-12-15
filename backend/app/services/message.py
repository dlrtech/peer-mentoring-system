"""Randevu mesajları (Faz 5, docs/api-contract.md §19). Sorumlu: Yusuf.

Kurallar randevu motorundadır: gönderme izni `_rejection("message", ...)` ile (yalnız
`approved`), engel `ensure_not_blocked` ile denetlenir; allowed_actions'taki "message"
de aynı kurallardan gelir. Okuma her durumda açıktır (yalnız taraflar, diğerlerine 404).

Gönderme, durum geçişleriyle aynı kilitleri aynı sırada alır (slot → kullanıcılar →
randevu, `_load_as_party`): eşzamanlı engelleme, hesap kapatma veya iptal ile yarışta
kontroller kilitten sonraki güncel satırla yapılır.
"""

from sqlalchemy import select
from sqlalchemy.orm import Session, selectinload

from app.models.appointment_message import AppointmentMessage
from app.models.user import User
from app.schemas.appointment import UserSummary
from app.schemas.message import MessageCreate, MessageListResponse, MessageResponse
from app.services.appointment import (
    _ensure_requester_active,
    _load_as_party,
    _rejection,
    as_utc,
    counterpart_id,
    utcnow,
)
from app.services.block import ensure_not_blocked, other_party
from app.services.notification import add_notification


def to_response(message: AppointmentMessage, user_id: int) -> MessageResponse:
    return MessageResponse(
        id=message.id,
        appointment_id=message.appointment_id,
        sender=UserSummary(id=message.sender.id, full_name=message.sender.full_name),
        body=message.body,
        is_mine=message.sender_user_id == user_id,
        created_at=as_utc(message.created_at),
    )


def list_messages(
    db: Session, user: User, appointment_id: int, limit: int, offset: int
) -> MessageListResponse:
    other_party(db, user.id, appointment_id)  # taraf değilse veya randevu yoksa 404
    rows = db.scalars(
        select(AppointmentMessage)
        .options(selectinload(AppointmentMessage.sender))
        .where(AppointmentMessage.appointment_id == appointment_id)
        .order_by(AppointmentMessage.created_at.asc(), AppointmentMessage.id.asc())
        .offset(offset)
        .limit(limit + 1)
    ).all()
    return MessageListResponse(
        items=[to_response(item, user.id) for item in rows[:limit]],
        limit=limit,
        offset=offset,
        has_more=len(rows) > limit,
    )


def send_message(
    db: Session, user: User, appointment_id: int, data: MessageCreate
) -> MessageResponse:
    appointment, role = _load_as_party(db, user, appointment_id)  # 404 + kilitler
    _ensure_requester_active(db, user)  # kilit beklerken hesap kapanmış olabilir (401)
    problem = _rejection("message", appointment, role, utcnow())
    if problem is not None:
        raise problem  # 409: randevu onaylı değil
    other_id = counterpart_id(appointment, user.id)
    ensure_not_blocked(db, user.id, other_id)  # 403

    message = AppointmentMessage(
        appointment_id=appointment.id, sender_user_id=user.id, body=data.body
    )
    db.add(message)
    add_notification(
        db,
        recipient_user_id=other_id,
        actor=user,
        appointment_id=appointment.id,
        notification_type="new_message",
        message=f"{user.full_name} size mesaj gönderdi.",
    )
    db.commit()
    db.refresh(message)
    return to_response(message, user.id)
