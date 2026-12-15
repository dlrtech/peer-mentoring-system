"""Randevu mesajı uç noktaları (Faz 5, docs/api-contract.md §19). Sorumlu: Yusuf."""

from fastapi import APIRouter, Depends, Path, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.schemas.message import MessageCreate, MessageListResponse, MessageResponse
from app.security.dependencies import get_verified_user
from app.security.rate_limit import MESSAGE_PER_USER, TOO_MANY_MESSAGES, enforce
from app.services.message import list_messages, send_message

router = APIRouter(prefix="/appointments", tags=["Messages"])


@router.get(
    "/{appointment_id}/messages",
    response_model=MessageListResponse,
    status_code=status.HTTP_200_OK,
)
def get_messages(
    appointment_id: int = Path(gt=0),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user),
):
    return list_messages(db, current_user, appointment_id, limit, offset)


@router.post(
    "/{appointment_id}/messages",
    response_model=MessageResponse,
    status_code=status.HTTP_201_CREATED,
)
def post_message(
    payload: MessageCreate,
    appointment_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user),
):
    enforce(MESSAGE_PER_USER, f"user:{current_user.id}", TOO_MANY_MESSAGES)  # QR-10
    return send_message(db, current_user, appointment_id, payload)
