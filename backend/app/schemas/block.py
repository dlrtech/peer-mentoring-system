"""Engelleme şemaları (Faz 4, docs/api-contract.md §21). Sorumlu: Mert."""

from datetime import datetime

from pydantic import BaseModel, ConfigDict, Field

from app.schemas.appointment import UserSummary


class BlockCreate(BaseModel):
    # Engellenecek kişi istemciden alınmaz; randevunun karşı tarafı sunucuda bulunur.
    model_config = ConfigDict(extra="forbid")

    appointment_id: int = Field(gt=0)


class BlockResponse(BaseModel):
    user: UserSummary
    created_at: datetime


class BlockListResponse(BaseModel):
    items: list[BlockResponse]
