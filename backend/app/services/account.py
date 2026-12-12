"""Hesap yönetimi: hesabı kapatma (Faz 5, UC-1, QR-09). Sorumlu: Dilara.

Kullanıcı satırı silinmez: randevu, mesaj ve şikâyet kayıtları ona bağlıdır
(ON DELETE RESTRICT) ve karşı tarafın geçmişi korunmalıdır. Bunun yerine kişisel
veriler anonimleştirilir ve deleted_at işaretlenir.

Veri saklama gerekçesi (QR-09, KVKK): appointment_messages ve şikâyet kayıtları silinmez.
Mesajlar şikâyet delilidir ve karşı tarafın randevu geçmişinin parçasıdır; kişisel veri
(ad, e-posta) anonimleştirildiği için mesaj satırları artık kişiyi tanımlamaz.
"""

import secrets
from datetime import datetime, timezone

from sqlalchemy import delete, or_, select
from sqlalchemy.orm import Session

from app.models import Appointment, EmailVerificationToken, MentorAvailabilitySlot, User
from app.security.password import hash_password
from app.services.appointment import ACTIVE_STATUSES, as_utc
from app.services.notification import add_notification

DELETED_NAME = "Silinmiş kullanıcı"


def _deleted_email(user_id: int) -> str:
    # .invalid alan adı hiçbir zaman gerçek bir adres olamaz (RFC 2606).
    return f"silinmis-{user_id}@silinmis.invalid"


def _close_appointment(db: Session, user: User, appointment: Appointment, now: datetime) -> None:
    """Aktif randevuyu kapatır ve karşı tarafa bildirim bırakır.
    Mentörün bekleyen talebi reddedilmiş, diğerleri iptal edilmiş sayılır."""
    is_mentor = appointment.slot.mentor_user_id == user.id

    if is_mentor and appointment.status == "pending":
        appointment.status = "rejected"
        appointment.responded_at = now
        notification_type = "appointment_rejected"
        message = "Mentör hesabını kapattığı için randevu talebiniz reddedildi."
    else:
        appointment.status = "cancelled"
        appointment.cancelled_at = now
        appointment.cancelled_by_user_id = user.id
        notification_type = "appointment_cancelled"
        message = "Karşı taraf hesabını kapattığı için randevu iptal edildi."

    add_notification(
        db,
        recipient_user_id=(
            appointment.mentee_user_id if is_mentor else appointment.slot.mentor_user_id
        ),
        actor=user,
        appointment_id=appointment.id,
        notification_type=notification_type,
        message=message,
    )


def close_account(db: Session, user: User) -> None:
    """Tek işlemde: aktif randevuları kapatır, uygunluk aralıklarını pasifleştirir,
    mentör profilini ve doğrulama token'larını siler, hesabı anonimleştirir."""
    now = datetime.now(timezone.utc)

    # Kilit sırası randevu talebiyle aynıdır (önce slot, sonra kullanıcı): aynı anda
    # gelen bir talep kapanan hesaba randevu açamaz ve kilitlenme (deadlock) oluşmaz.
    slots = db.scalars(
        select(MentorAvailabilitySlot)
        .where(MentorAvailabilitySlot.mentor_user_id == user.id)
        .order_by(MentorAvailabilitySlot.id)
        .with_for_update()
    ).all()
    db.execute(select(User.id).where(User.id == user.id).with_for_update())

    appointments = db.scalars(
        select(Appointment)
        .join(Appointment.slot)
        .where(
            Appointment.status.in_(ACTIVE_STATUSES),
            or_(
                Appointment.mentee_user_id == user.id,
                MentorAvailabilitySlot.mentor_user_id == user.id,
            ),
        )
        .order_by(Appointment.id)
        .with_for_update(of=Appointment)
    ).all()

    for appointment in appointments:
        # Başlamış onaylı randevu gerçekleşmiş olabilir; geçmiş kaydı değiştirilmez.
        if appointment.status == "approved" and as_utc(appointment.slot.starts_at) <= now:
            continue
        _close_appointment(db, user, appointment, now)

    for slot in slots:
        slot.is_active = False

    if user.mentor_profile is not None:
        db.delete(user.mentor_profile)  # verdiği dersler cascade ile silinir

    db.execute(delete(EmailVerificationToken).where(EmailVerificationToken.user_id == user.id))

    user.full_name = DELETED_NAME
    user.email = _deleted_email(user.id)
    user.password_hash = hash_password(secrets.token_urlsafe(32))
    user.is_verified = False
    user.is_admin = False
    user.deleted_at = now

    db.commit()
