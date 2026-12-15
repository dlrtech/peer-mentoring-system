"""Randevu puanlama ve yorum servisi (Faz 5, docs/api-contract.md §25). Sorumlu: Hilal."""

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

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
from app.services.appointment import (
    ALREADY_REVIEWED,
    MENTEE_ONLY,
    NOT_REVIEWABLE,
    as_utc,
    load_reviewable,
)

ONLY_MENTEE_CAN_REVIEW = MENTEE_ONLY
REVIEW_WRONG_STATE = NOT_REVIEWABLE
MENTOR_NOT_FOUND = "Mentör bulunamadı."


def create_review(
    db: Session, user: User, appointment_id: int, payload: ReviewCreate
) -> ReviewResponse:
    appointment = load_reviewable(db, user, appointment_id)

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
