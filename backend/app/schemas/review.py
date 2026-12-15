"""Randevu puanlama ve yorum şemaları (Faz 5, docs/api-contract.md §25). Sorumlu: Hilal."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field, field_validator


class ReviewCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    rating: int = Field(ge=1, le=5)
    comment: str | None = Field(default=None)

    @field_validator("rating", mode="before")
    @classmethod
    def require_strict_int(cls, value):
        if type(value) is not int:
            raise ValueError("Puan tam sayı olmalıdır.")
        return value

    @field_validator("comment")
    @classmethod
    def validate_comment(cls, value: str | None) -> str | None:
        if value is None:
            return None
        trimmed = value.strip()
        if not trimmed:
            raise ValueError("Yorum boş olamaz.")
        if len(trimmed) > 1000:
            raise ValueError("Yorum en fazla 1000 karakter olabilir.")
        return trimmed


class ReviewResponse(BaseModel):
    id: int
    appointment_id: int
    rating: int
    comment: str | None
    created_at: datetime


class MentorReviewItem(BaseModel):
    id: int
    rating: int
    comment: str | None
    created_at: datetime


class MentorReviewListResponse(BaseModel):
    items: list[MentorReviewItem]
    limit: int
    offset: int
    has_more: bool
