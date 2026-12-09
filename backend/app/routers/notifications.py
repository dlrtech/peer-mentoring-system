"""Bildirim uç noktaları (Faz 4, docs/api-contract.md §16). Sorumlu: Yusuf."""

from fastapi import APIRouter, Depends, Path, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.schemas.notification import (
    NotificationListResponse,
    NotificationResponse,
    ReadAllResponse,
    UnreadCountResponse,
)
from app.security.dependencies import get_verified_user
from app.services.notification import (
    list_notifications,
    mark_all_read,
    mark_read,
    unread_count,
)

router = APIRouter(prefix="/notifications", tags=["Notifications"])


@router.get("", response_model=NotificationListResponse, status_code=status.HTTP_200_OK)
def get_notifications(
    limit: int = Query(default=20, ge=1, le=50),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user),
):
    return list_notifications(db, current_user, limit, offset)


@router.get(
    "/unread-count", response_model=UnreadCountResponse, status_code=status.HTTP_200_OK
)
def get_unread_count(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user),
):
    return UnreadCountResponse(unread_count=unread_count(db, current_user))


@router.patch(
    "/read-all", response_model=ReadAllResponse, status_code=status.HTTP_200_OK
)
def read_all_notifications(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user),
):
    return ReadAllResponse(updated=mark_all_read(db, current_user))


@router.patch(
    "/{notification_id}/read",
    response_model=NotificationResponse,
    status_code=status.HTTP_200_OK,
)
def read_notification(
    notification_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user),
):
    return mark_read(db, current_user, notification_id)
