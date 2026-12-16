"""Admin şemaları (Faz 5, UC-7, docs/api-contract.md §24). Sorumlu: Mert."""

from datetime import datetime
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, StringConstraints

from app.schemas.appointment import UserSummary
from app.schemas.complaint import ComplaintCategory, ComplaintStatus


class ComplaintDecisionCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    status: Literal["resolved", "dismissed"]
    reason: Annotated[str, StringConstraints(strip_whitespace=True, min_length=10, max_length=2000)]


class ComplaintDecision(BaseModel):
    decided_by: UserSummary
    reason: str
    decided_at: datetime


class AdminComplaintResponse(BaseModel):
    id: int
    appointment_id: int
    reporter: UserSummary
    reported_user: UserSummary
    category: ComplaintCategory
    description: str
    status: ComplaintStatus
    created_at: datetime
    decision: ComplaintDecision | None


class AdminComplaintListResponse(BaseModel):
    items: list[AdminComplaintResponse]
    limit: int
    offset: int
    has_more: bool


class AdminMessageResponse(BaseModel):
    id: int
    sender: UserSummary
    body: str
    created_at: datetime


class AdminMessageListResponse(BaseModel):
    items: list[AdminMessageResponse]
    limit: int
    offset: int
    has_more: bool


class UserStats(BaseModel):
    total: int
    verified: int
    mentors: int


class AdminStatsResponse(BaseModel):
    users: UserStats
    appointments: dict[str, int]
    complaints: dict[str, int]
