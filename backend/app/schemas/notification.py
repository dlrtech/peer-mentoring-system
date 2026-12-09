"""Bildirim şemaları (Faz 4, docs/api-contract.md §16). Sorumlu: Yusuf."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel

NotificationType = Literal[
    "appointment_requested",
    "appointment_approved",
    "appointment_rejected",
    "appointment_cancelled",
    "appointment_completed",
    "new_message",
]


class ActorSummary(BaseModel):
    id: int
    full_name: str


class NotificationResponse(BaseModel):
    id: int
    type: NotificationType
    message: str
    actor: ActorSummary | None
    appointment_id: int | None
    is_read: bool
    created_at: datetime


class NotificationListResponse(BaseModel):
    items: list[NotificationResponse]
    limit: int
    offset: int
    has_more: bool


class UnreadCountResponse(BaseModel):
    unread_count: int


class ReadAllResponse(BaseModel):
    updated: int
