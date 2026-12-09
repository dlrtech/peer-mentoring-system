from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

from app.models.appointment import Appointment
from app.models.mentor import MentorProfile
from app.models.mentor_availability_slot import MentorAvailabilitySlot
from app.schemas.availability_slot import (
    AvailabilitySlotCreate,
    AvailabilitySlotUpdate,
)


ACTIVE_APPOINTMENT_STATUSES = ("pending", "approved")


def _utc_now() -> datetime:
    return datetime.now(timezone.utc)


def _to_utc(value: datetime) -> datetime:
    if value.tzinfo is None or value.utcoffset() is None:
        return value.replace(tzinfo=timezone.utc)

    return value.astimezone(timezone.utc)


def _get_mentor_profile(db: Session, user_id: int) -> MentorProfile:
    profile = db.scalar(
        select(MentorProfile).where(MentorProfile.user_id == user_id)
    )

    if profile is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Mentör profili bulunamadı.",
        )

    return profile


def _get_owned_slot(
    db: Session,
    user_id: int,
    slot_id: int,
) -> MentorAvailabilitySlot:
    slot = db.scalar(
        select(MentorAvailabilitySlot)
        .where(
            MentorAvailabilitySlot.id == slot_id,
            MentorAvailabilitySlot.mentor_user_id == user_id,
        )
        .with_for_update()
    )

    if slot is None:
        raise HTTPException(
            status_code=status.HTTP_404_NOT_FOUND,
            detail="Uygunluk aralığı bulunamadı.",
        )

    return slot


def _has_appointment_history(db: Session, slot_id: int) -> bool:
    appointment_id = db.scalar(
        select(Appointment.id)
        .where(Appointment.slot_id == slot_id)
        .limit(1)
    )
    return appointment_id is not None


def _has_active_appointment(db: Session, slot_id: int) -> bool:
    appointment_id = db.scalar(
        select(Appointment.id)
        .where(
            Appointment.slot_id == slot_id,
            Appointment.status.in_(ACTIVE_APPOINTMENT_STATUSES),
        )
        .limit(1)
    )
    return appointment_id is not None


def _ensure_future(starts_at: datetime) -> None:
    if _to_utc(starts_at) <= _utc_now():
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Başlangıç zamanı gelecekte olmalıdır.",
        )


def _ensure_no_overlap(
    db: Session,
    mentor_user_id: int,
    starts_at: datetime,
    ends_at: datetime,
    exclude_slot_id: int | None = None,
) -> None:
    statement = select(MentorAvailabilitySlot).where(
        MentorAvailabilitySlot.mentor_user_id == mentor_user_id,
        MentorAvailabilitySlot.is_active.is_(True),
        MentorAvailabilitySlot.starts_at < ends_at,
        MentorAvailabilitySlot.ends_at > starts_at,
    )

    if exclude_slot_id is not None:
        statement = statement.where(
            MentorAvailabilitySlot.id != exclude_slot_id
        )

    if db.scalars(statement).first() is not None:
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bu saat aralığı başka bir uygunluk aralığıyla çakışıyor.",
        )


def list_slots(
    db: Session,
    user_id: int,
    include_inactive: bool = False,
) -> list[MentorAvailabilitySlot]:
    _get_mentor_profile(db, user_id)

    statement = select(MentorAvailabilitySlot).where(
        MentorAvailabilitySlot.mentor_user_id == user_id
    )

    if not include_inactive:
        statement = statement.where(
            MentorAvailabilitySlot.is_active.is_(True)
        )

    statement = statement.order_by(
        MentorAvailabilitySlot.starts_at.asc(),
        MentorAvailabilitySlot.id.asc(),
    )

    return list(db.scalars(statement).all())


def create_slot(
    db: Session,
    user_id: int,
    data: AvailabilitySlotCreate,
) -> MentorAvailabilitySlot:
    _get_mentor_profile(db, user_id)

    starts_at = _to_utc(data.starts_at)
    ends_at = _to_utc(data.ends_at)

    _ensure_future(starts_at)
    _ensure_no_overlap(db, user_id, starts_at, ends_at)

    slot = MentorAvailabilitySlot(
        mentor_user_id=user_id,
        starts_at=starts_at,
        ends_at=ends_at,
        is_active=True,
    )

    db.add(slot)

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Uygunluk aralığı oluşturulamadı; saat çakışması olabilir.",
        )

    db.refresh(slot)
    return slot


def update_slot(
    db: Session,
    user_id: int,
    slot_id: int,
    data: AvailabilitySlotUpdate,
) -> MentorAvailabilitySlot:
    slot = _get_owned_slot(db, user_id, slot_id)

    starts_at = (
        _to_utc(data.starts_at)
        if data.starts_at is not None
        else _to_utc(slot.starts_at)
    )
    ends_at = (
        _to_utc(data.ends_at)
        if data.ends_at is not None
        else _to_utc(slot.ends_at)
    )

    if ends_at <= starts_at:
        raise HTTPException(
            status_code=status.HTTP_422_UNPROCESSABLE_CONTENT,
            detail="Bitiş zamanı başlangıç zamanından sonra olmalıdır.",
        )

    time_changed = (
        starts_at != _to_utc(slot.starts_at)
        or ends_at != _to_utc(slot.ends_at)
    )

    if not time_changed:
        return slot

    if _has_appointment_history(db, slot.id):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Randevu geçmişi bulunan uygunluk aralığının zamanı değiştirilemez.",
        )

    _ensure_future(starts_at)

    if slot.is_active:
        _ensure_no_overlap(
            db,
            user_id,
            starts_at,
            ends_at,
            exclude_slot_id=slot.id,
        )

    slot.starts_at = starts_at
    slot.ends_at = ends_at

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Uygunluk aralığı güncellenemedi; saat çakışması olabilir.",
        )

    db.refresh(slot)
    return slot


def deactivate_slot(
    db: Session,
    user_id: int,
    slot_id: int,
) -> MentorAvailabilitySlot:
    slot = _get_owned_slot(db, user_id, slot_id)

    if not slot.is_active:
        return slot

    if _has_active_appointment(db, slot.id):
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Bekleyen veya onaylanmış randevusu bulunan uygunluk aralığı pasifleştirilemez.",
        )

    slot.is_active = False

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status_code=status.HTTP_409_CONFLICT,
            detail="Uygunluk aralığı pasifleştirilemedi.",
        )

    db.refresh(slot)
    return slot