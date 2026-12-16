"""Hesap yönetimi: hesabı kapatma (Faz 5, UC-1, QR-09). Sorumlu: Dilara.

Kullanıcı satırı silinmez: randevu, mesaj ve şikâyet kayıtları ona bağlıdır
(ON DELETE RESTRICT) ve karşı tarafın geçmişi korunmalıdır. Bunun yerine kişisel
veriler anonimleştirilir ve deleted_at işaretlenir.

Veri saklama gerekçesi (QR-09, KVKK): appointment_messages ve şikâyet kayıtları silinmez.
Mesajlar şikâyet delilidir ve karşı tarafın randevu geçmişinin parçasıdır; kişisel veri
(ad, e-posta) anonimleştirilir; ancak kullanıcının yazdığı metinler (mesaj, şikâyet açıklaması,
not) ve eski bildirim metinleri kişisel bilgi içerebilir. Kayıtların kişiyi tanımlamadığı veya KVKK
ile tamamen uyumlu olduğu iddia edilmez; saklama süresi ve silme politikası ayrıca değerlendirilmelidir.
"""

import secrets
from collections.abc import Callable
from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import delete, or_, select, update
from sqlalchemy.orm import Session

from app.models import (
    Appointment,
    AppointmentReview,
    EmailVerificationToken,
    MentorAvailabilitySlot,
    User,
)
from app.security.password import hash_password
from app.services.appointment import ACTIVE_STATUSES, _lock_users, as_utc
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


MAX_LOCK_ATTEMPTS = 5


def _parties(appointments: list[Appointment]) -> set[int]:
    return {i for a in appointments for i in (a.mentee_user_id, a.slot.mentor_user_id)}


def _lock_for_close(
    db: Session, user: User
) -> tuple[list[MentorAvailabilitySlot], list[Appointment]]:
    """Kapatmanın kilitlerini randevu motoruyla aynı sırayla alır: kullanıcının slotları,
    ilgili tüm kullanıcılar (kimlik sırasıyla), sonra aktif randevular.

    Karşı tarafların satırları da kilitlenir: bildirimin yabancı anahtarı o satırda paylaşımlı
    kilit ister; onay/ret işlemi o satırı tutuyorsa ve biz yalnızca kendimizinkini tutuyorsak
    iki işlem birbirini bekler (deadlock). Hangi kullanıcıların gerektiği, kilitler alınmadan
    önce bilinemez; kilitler alınırken yeni bir randevu oluşmuş olabilir (Tuğba'nın #51
    incelemesi). Sonradan çıkan karşı tarafı sırasız kilitlemek ortak sırayı bozar. Bu yüzden
    alınan kilitler bir SAVEPOINT içindedir: kümede eksik kullanıcı çıkarsa SAVEPOINT geri
    alınır (kilitler bırakılır) ve genişleyen kümeyle baştan, yine kimlik sırasıyla denenir.
    Kilitleri tutarken yeni randevu açılamaz: talepler kullanıcı satırını ve slotu kilitler."""
    active_filter = (
        Appointment.status.in_(ACTIVE_STATUSES),
        or_(
            Appointment.mentee_user_id == user.id,
            MentorAvailabilitySlot.mentor_user_id == user.id,
        ),
    )
    party_rows = db.execute(
        select(Appointment.mentee_user_id, MentorAvailabilitySlot.mentor_user_id)
        .join(Appointment.slot)
        .where(*active_filter)
    ).all()
    known = {user.id, *(i for row in party_rows for i in row)}

    for _ in range(MAX_LOCK_ATTEMPTS):
        savepoint = db.begin_nested()
        slots = db.scalars(
            select(MentorAvailabilitySlot)
            .where(MentorAvailabilitySlot.mentor_user_id == user.id)
            .order_by(MentorAvailabilitySlot.id)
            .with_for_update()
        ).all()
        _lock_users(db, *known)
        appointments = db.scalars(
            select(Appointment)
            .join(Appointment.slot)
            .where(*active_filter)
            .order_by(Appointment.id)
            .with_for_update(of=Appointment)
            .execution_options(populate_existing=True)
        ).all()
        missing = _parties(appointments) - known
        if not missing:
            savepoint.commit()  # kilitler işlemin sonuna kadar tutulur
            return list(slots), list(appointments)
        savepoint.rollback()
        known |= missing

    raise HTTPException(
        status.HTTP_409_CONFLICT,
        "Hesap şu anda kapatılamadı, yoğun randevu işlemi var. Lütfen tekrar deneyin.",
    )


def lock_active_user(db: Session, user: User) -> None:
    """Profil ve parola güncellemesinden önce çağrılır: kullanıcı satırını kilitler ve DB'den
    yeniler. Hesap, kullanıcı okunduktan sonra kapatılıp anonimleştirilmişse güncelleme
    reddedilir (401); aksi halde bekleyen PATCH, kapatmanın yazdığı anonim adı eski kişisel
    adla ezerdi (Tuğba'nın #51 incelemesi). Kapatma da aynı satırı kilitlediği için ya bu
    işlem önce biter ya da kapatma sonrası burada 401 alır."""
    db.execute(
        select(User.id)
        .where(User.id == user.id)
        .with_for_update()
        .execution_options(populate_existing=True)
    )
    db.refresh(user)
    if user.deleted_at is not None:
        raise HTTPException(status.HTTP_401_UNAUTHORIZED, "Geçersiz veya eksik kimlik bilgisi.")


def close_account(
    db: Session, user: User, recheck: Callable[[], None] | None = None
) -> None:
    """Tek işlemde: aktif randevuları kapatır, uygunluk aralıklarını pasifleştirir,
    mentör profilini ve doğrulama token'larını siler, hesabı anonimleştirir.

    `recheck`, kullanıcı satırı kilitlenip DB'den yenilendikten sonra çağrılır (örn. parolayı
    güncel özetle yeniden doğrulamak). Kilit beklerken eşzamanlı bir parola değişikliği commit
    olduysa, kilit öncesi yapılan doğrulama eskimiş olur (Tuğba'nın #51 incelemesi). Burada
    doğrudan kullanıcı kilidi alınmaz: ortak sıra (slot, kullanıcılar, randevu) `_lock_for_close`
    içinde korunur. `recheck` veya hesap durumu reddederse işlem geri alınıp kilitler bırakılır."""
    now = datetime.now(timezone.utc)

    slots, appointments = _lock_for_close(db, user)
    try:
        db.refresh(user)  # kilit beklerken commit edilen değişiklikleri al
        if user.deleted_at is not None:
            raise HTTPException(
                status.HTTP_401_UNAUTHORIZED, "Geçersiz veya eksik kimlik bilgisi."
            )
        if recheck is not None:
            recheck()
    except HTTPException:
        db.rollback()
        raise

    for appointment in appointments:
        # Başlamış onaylı randevu gerçekleşmiş olabilir; geçmiş kaydı değiştirilmez.
        if appointment.status == "approved" and as_utc(appointment.slot.starts_at) <= now:
            continue
        _close_appointment(db, user, appointment, now)

    # Hesabını kapatan kullanıcı mentiyse, verdiği değerlendirmelerdeki
    # yorumu temizle; puanı ve değerlendirme kaydını koru.
    db.execute(
        update(AppointmentReview)
        .where(
            AppointmentReview.appointment_id.in_(
                select(Appointment.id).where(
                    Appointment.mentee_user_id == user.id
                )
            )
        )
        .values(comment=None)
    )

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
