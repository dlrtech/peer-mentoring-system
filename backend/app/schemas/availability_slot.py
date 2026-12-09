from datetime import datetime

from pydantic import BaseModel, ConfigDict, model_validator


def validate_timezone(value: datetime, field_name: str) -> None:
    if value.tzinfo is None or value.utcoffset() is None:
        raise ValueError(f"{field_name} saat dilimi bilgisi içermelidir.")


class AvailabilitySlotCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    starts_at: datetime
    ends_at: datetime

    @model_validator(mode="after")
    def validate_time_range(self) -> "AvailabilitySlotCreate":
        validate_timezone(self.starts_at, "Başlangıç zamanı")
        validate_timezone(self.ends_at, "Bitiş zamanı")

        if self.ends_at <= self.starts_at:
            raise ValueError("Bitiş zamanı başlangıç zamanından sonra olmalıdır.")

        return self


class AvailabilitySlotUpdate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    starts_at: datetime | None = None
    ends_at: datetime | None = None

    @model_validator(mode="after")
    def validate_update(self) -> "AvailabilitySlotUpdate":
        if not self.model_fields_set:
            raise ValueError("En az bir alan göndermelisiniz.")

        field_labels = {
            "starts_at": "Başlangıç zamanı",
            "ends_at": "Bitiş zamanı",
        }

        for field_name in self.model_fields_set:
            value = getattr(self, field_name)

            if value is None:
                raise ValueError("Tarih ve saat alanları boş bırakılamaz.")

            validate_timezone(value, field_labels[field_name])

        return self


class AvailabilitySlotResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    mentor_user_id: int
    starts_at: datetime
    ends_at: datetime
    is_active: bool
    created_at: datetime
    updated_at: datetime