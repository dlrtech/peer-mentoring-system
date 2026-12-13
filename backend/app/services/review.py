"""Puanlama ve yorum servisi (Faz 5, docs/api-contract.md §25). Sorumlu: Hilal.

NOT: Tuğba'nın Review modeli develop dalına merge edildiğinde `Review` importu
aktif edilecek ve randevu motorundaki review uygunluk kontrolüne bağlanacaktır.
"""

from datetime import datetime, timezone

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.models.appointment import Appointment
from app.models.mentor import MentorProfile
from app.models.mentor_availability_slot import MentorAvailabilitySlot
from app.models.user import User
from app.schemas.review import (
    MentorReviewItem,
    MentorReviewListResponse,
    ReviewCreate,
    ReviewResponse,
)
# TODO(Tuğba merge): from app.models.review import Review

APPOINTMENT_NOT_FOUND = "Randevu bulunamadı."
MENTOR_NOT_FOUND = "Mentör bulunamadı."
ONLY_MENTEE_CAN_REVIEW = "Bu randevuyu yalnızca ilgili öğrenci değerlendirebilir."
CANNOT_REVIEW_APPOINTMENT = "Bu randevu değerlendirilemez."
ALREADY_REVIEWED = "Bu randevu için zaten değerlendirme yaptınız."


def _as_utc(value: datetime) -> datetime:
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def can_review_appointment(db: Session, appointment: Appointment, user: User) -> bool:
    """Değerlendirme uygunluk kontrolü (Yusuf'un motor kuralıyla ortaklaşacak)."""
    if appointment.mentee_user_id != user.id:
        return False
    if appointment.status == "completed":
        return True
    if appointment.status == "approved" and appointment.slot is not None:
        mentor_user = db.get(User, appointment.slot.mentor_user_id)
        slot_ended = _as_utc(appointment.slot.ends_at) <= datetime.now(timezone.utc)
        if slot_ended and mentor_user is not None and not mentor_user.is_active:
            return True
    return False


def create_review(
    db: Session, user: User, appointment_id: int, data: ReviewCreate
) -> ReviewResponse:
    appointment = db.scalar(
        select(Appointment)
        .options(selectinload(Appointment.slot))
        .where(Appointment.id == appointment_id)
    )
    if appointment is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, APPOINTMENT_NOT_FOUND)

    is_mentor = (
        appointment.slot is not None
        and appointment.slot.mentor_user_id == user.id
    )
    if appointment.mentee_user_id != user.id and not is_mentor:
        raise HTTPException(status.HTTP_404_NOT_FOUND, APPOINTMENT_NOT_FOUND)

    if is_mentor:
        raise HTTPException(status.HTTP_403_FORBIDDEN, ONLY_MENTEE_CAN_REVIEW)

    if not can_review_appointment(db, appointment, user):
        raise HTTPException(status.HTTP_409_CONFLICT, CANNOT_REVIEW_APPOINTMENT)

    # TODO(Tuğba merge): Review modelini kullanarak kayıt oluşturma
    # review = Review(
    #     appointment_id=appointment.id,
    #     mentor_user_id=appointment.slot.mentor_user_id,
    #     mentee_user_id=user.id,
    #     rating=data.rating,
    #     comment=data.comment,
    # )
    # db.add(review)
    # try:
    #     db.commit()
    # except IntegrityError:
    #     db.rollback()
    #     raise HTTPException(status.HTTP_409_CONFLICT, ALREADY_REVIEWED)
    # db.refresh(review)
    # return ReviewResponse(
    #     id=review.id,
    #     appointment_id=review.appointment_id,
    #     rating=review.rating,
    #     comment=review.comment,
    #     created_at=review.created_at,
    # )
    raise NotImplementedError("Review modeli merge edilmeyi bekliyor.")


def list_mentor_reviews(
    db: Session, mentor_id: int, limit: int = 20, offset: int = 0
) -> MentorReviewListResponse:
    profile = db.get(MentorProfile, mentor_id)
    if profile is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, MENTOR_NOT_FOUND)

    # TODO(Tuğba merge): Review tablosundan mentor_user_id == profile.user_id ile
    # en yeniden eskiye (created_at.desc(), id.desc()) limit + 1 kayıt çekilecek;
    # öğrenci hesabı pasifse (!mentee.is_active) comment None döndürülecek.
    return MentorReviewListResponse(
        items=[],
        limit=limit,
        offset=offset,
        has_more=False,
    )
