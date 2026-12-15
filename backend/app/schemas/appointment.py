"""Randevu şemaları (Faz 4, docs/api-contract.md §18). Sorumlu: Yusuf."""

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator

AppointmentStatus = Literal["pending", "approved", "rejected", "cancelled", "completed"]
AppointmentAction = Literal["approve", "reject", "cancel", "complete", "message", "review"]


class AppointmentCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    slot_id: int = Field(gt=0)
    course_id: int = Field(gt=0)
    request_note: str | None = Field(default=None, max_length=500)

    @field_validator("request_note")
    @classmethod
    def strip_note(cls, value: str | None) -> str | None:
        if value is None:
            return None
        value = value.strip()
        return value or None


class SlotSummary(BaseModel):
    id: int
    starts_at: datetime
    ends_at: datetime


class CourseSummary(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    code: str
    name: str


class UserSummary(BaseModel):
    id: int
    full_name: str


class MentorSummary(UserSummary):
    # id kullanıcı kimliğidir (users.id); mentor_id ise arama ve boş slot uç noktalarındaki
    # mentör profili kimliğidir (mentor_profiles.id). "Bu mentörden yeni randevu al" için gerekir.
    mentor_id: int | None


class AppointmentResponse(BaseModel):
    id: int
    status: AppointmentStatus
    request_note: str | None
    slot: SlotSummary
    course: CourseSummary
    mentor: MentorSummary
    mentee: UserSummary
    my_role: Literal["mentor", "mentee"]
    my_rating: int | None
    allowed_actions: list[AppointmentAction]
    my_rating: int | None = None  # öğrencinin verdiği puan (1-5); yoksa veya mentörse null
    created_at: datetime
    updated_at: datetime
    responded_at: datetime | None
    cancelled_at: datetime | None
    cancelled_by_user_id: int | None
    completed_at: datetime | None


class AppointmentListResponse(BaseModel):
    items: list[AppointmentResponse]
    limit: int
    offset: int
    has_more: bool
