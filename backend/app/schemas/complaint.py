"""Şikâyet şemaları (Faz 4, docs/api-contract.md §22). Sorumlu: Mert."""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, StringConstraints

from app.schemas.appointment import UserSummary

ComplaintCategory = Literal["harassment", "inappropriate_content", "no_show", "spam", "other"]
ComplaintStatus = Literal["open", "resolved", "dismissed"]


class ComplaintCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    category: ComplaintCategory
    description: Annotated[
        str, StringConstraints(strip_whitespace=True, min_length=10, max_length=2000)
    ]


class ComplaintResponse(BaseModel):
    id: int
    appointment_id: int
    reported_user: UserSummary
    category: ComplaintCategory
    description: str
    status: ComplaintStatus
    created_at: datetime


class ComplaintListResponse(BaseModel):
    items: list[ComplaintResponse]
