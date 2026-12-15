"""Randevu puanlama ve yorum uç noktaları (Faz 5, docs/api-contract.md §25). Sorumlu: Hilal."""

from fastapi import APIRouter, Depends, Path, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.schemas.review import MentorReviewListResponse, ReviewCreate, ReviewResponse
from app.security.dependencies import get_verified_user
from app.services.review import create_review, list_mentor_reviews

appointments_router = APIRouter(prefix="/appointments", tags=["Reviews"])
mentors_router = APIRouter(prefix="/mentors", tags=["Reviews"])


@appointments_router.post(
    "/{appointment_id}/reviews",
    response_model=ReviewResponse,
    status_code=status.HTTP_201_CREATED,
)
def post_appointment_review(
    payload: ReviewCreate,
    appointment_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user),
):
    return create_review(db, current_user, appointment_id, payload)


@mentors_router.get(
    "/{mentor_id}/reviews",
    response_model=MentorReviewListResponse,
    status_code=status.HTTP_200_OK,
)
def get_mentor_reviews(
    mentor_id: int = Path(gt=0),
    limit: int = Query(default=20, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user),
):
    return list_mentor_reviews(db, mentor_id, limit, offset)
