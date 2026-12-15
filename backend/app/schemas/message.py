"""Randevu mesajı şemaları (Faz 5, docs/api-contract.md §19). Sorumlu: Yusuf."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, field_validator

from app.schemas.appointment import UserSummary

MESSAGE_MAX_LENGTH = 2000


class MessageCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    body: str

    @field_validator("body")
    @classmethod
    def strip_body(cls, value: str) -> str:
        value = value.strip()
        if not value:
            raise ValueError("Mesaj boş olamaz.")
        if len(value) > MESSAGE_MAX_LENGTH:
            raise ValueError(f"Mesaj en fazla {MESSAGE_MAX_LENGTH} karakter olabilir.")
        return value


class MessageResponse(BaseModel):
    id: int
    appointment_id: int
    sender: UserSummary
    body: str
    is_mine: bool
    created_at: datetime


class MessageListResponse(BaseModel):
    items: list[MessageResponse]
    limit: int
    offset: int
    has_more: bool
