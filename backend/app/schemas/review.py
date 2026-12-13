"""Puanlama ve yorum şemaları (Faz 5, docs/api-contract.md §23). Sorumlu: Hilal."""

from datetime import datetime
from typing import Annotated

from pydantic import BaseModel, ConfigDict, Field, StrictInt, StringConstraints


class ReviewCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    rating: StrictInt = Field(ge=1, le=5)
    comment: (
        Annotated[str, StringConstraints(strip_whitespace=True, min_length=1, max_length=1000)]
        | None
    ) = None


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
