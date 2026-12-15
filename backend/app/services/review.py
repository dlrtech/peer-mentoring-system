"""Randevu puanlama ve yorum servisi (Faz 5, docs/api-contract.md §25). Sorumlu: Hilal."""

from datetime import datetime

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.models.appointment import Appointment
from app.models.appointment_review import AppointmentReview
from app.models.mentor import MentorProfile
from app.models.mentor_availability_slot import MentorAvailabilitySlot
from app.models.user import User
from app.schemas.review import (
    MentorReviewItem,
    MentorReviewListResponse,
    ReviewCreate,
    ReviewResponse,
)
from app.services.appointment import NOT_FOUND, _lock_users, as_utc, utcnow

ONLY_MENTEE_CAN_REVIEW = "Bu işlemi yalnızca öğrenci yapabilir."
REVIEW_WRONG_STATE = "Randevu değerlendirme için uygun durumda değil."
ALREADY_REVIEWED = "Bu randevu zaten değerlendirilmiş."
MENTOR_NOT_FOUND = "Mentör bulunamadı."


def can_review_appointment(
    appointment: Appointment, role: str, now: datetime
) -> bool:
    """Randevu değerlendirilebilir mi (§25).
    Koşullar: öğrenci tarafı + henüz değerlendirilmemiş + (completed VEYA
    (approved + bitiş saati geçmiş + mentör hesabı kapatılmış))."""
    if role != "mentee":
        return False
    if appointment.review is not None:
        return False
    if appointment.status == "completed":
        return True
    if appointment.status == "approved":
        ends_at = as_utc(appointment.slot.ends_at)
        mentor = appointment.slot.mentor
        if ends_at is not None and now >= ends_at and mentor is not None and mentor.deleted_at is not None:
            return True
    return False


def create_review(
    db: Session, user: User, appointment_id: int, payload: ReviewCreate
) -> ReviewResponse:
    parties = db.execute(
        select(
            Appointment.slot_id,
            Appointment.mentee_user_id,
            MentorAvailabilitySlot.mentor_user_id,
        )
        .join(Appointment.slot)
        .where(Appointment.id == appointment_id)
    ).first()
    if parties is None or user.id not in (parties.mentee_user_id, parties.mentor_user_id):
        raise HTTPException(status.HTTP_404_NOT_FOUND, NOT_FOUND)

    if parties.mentor_user_id == user.id:
        raise HTTPException(status.HTTP_403_FORBIDDEN, ONLY_MENTEE_CAN_REVIEW)

    # Kilit sırası: slot -> users -> appointment (deadlock önlemi)
    db.execute(
        select(MentorAvailabilitySlot.id)
        .where(MentorAvailabilitySlot.id == parties.slot_id)
        .with_for_update()
    )
    _lock_users(db, parties.mentor_user_id, parties.mentee_user_id)

    appointment = db.scalar(
        select(Appointment)
        .where(Appointment.id == appointment_id)
        .options(
            selectinload(Appointment.slot).selectinload(MentorAvailabilitySlot.mentor),
            selectinload(Appointment.review),
        )
        .with_for_update(of=Appointment)
        .execution_options(populate_existing=True)
    )
    if appointment is None or appointment.mentee_user_id != user.id:
        raise HTTPException(status.HTTP_404_NOT_FOUND, NOT_FOUND)

    if appointment.review is not None:
        raise HTTPException(status.HTTP_409_CONFLICT, ALREADY_REVIEWED)

    if not can_review_appointment(appointment, "mentee", utcnow()):
        raise HTTPException(status.HTTP_409_CONFLICT, REVIEW_WRONG_STATE)

    review = AppointmentReview(
        appointment_id=appointment.id,
        rating=payload.rating,
        comment=payload.comment,
    )
    db.add(review)

    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, ALREADY_REVIEWED)

    db.refresh(review)
    return ReviewResponse(
        id=review.id,
        appointment_id=review.appointment_id,
        rating=review.rating,
        comment=review.comment,
        created_at=as_utc(review.created_at),
    )


def list_mentor_reviews(
    db: Session, mentor_profile_id: int, limit: int, offset: int
) -> MentorReviewListResponse:
    profile = db.get(MentorProfile, mentor_profile_id)
    if profile is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, MENTOR_NOT_FOUND)

    rows = db.scalars(
        select(AppointmentReview)
        .join(AppointmentReview.appointment)
        .join(Appointment.slot)
        .where(MentorAvailabilitySlot.mentor_user_id == profile.user_id)
        .order_by(AppointmentReview.created_at.desc(), AppointmentReview.id.desc())
        .offset(offset)
        .limit(limit + 1)
    ).all()

    return MentorReviewListResponse(
        items=[
            MentorReviewItem(
                id=item.id,
                rating=item.rating,
                comment=item.comment,
                created_at=as_utc(item.created_at),
            )
            for item in rows[:limit]
        ],
        limit=limit,
        offset=offset,
        has_more=len(rows) > limit,
    )
