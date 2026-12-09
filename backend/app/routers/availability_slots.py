from fastapi import APIRouter, Depends, Path, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.schemas.availability_slot import (
    AvailabilitySlotCreate,
    AvailabilitySlotUpdate,
    AvailabilitySlotResponse,
)
from app.security.dependencies import get_verified_user
from app.services.availability_slot import (
    create_slot,
    deactivate_slot,
    list_slots,
    update_slot,
)


router = APIRouter(
    prefix="/availability-slots",
    tags=["Uygunluk Takvimi"],
)


@router.get(
    "",
    response_model=list[AvailabilitySlotResponse],
    status_code=status.HTTP_200_OK,
)
def get_availability_slots(
    include_inactive: bool = Query(default=False),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user),
):
    return list_slots(
        db,
        current_user.id,
        include_inactive=include_inactive,
    )


@router.post(
    "",
    response_model=AvailabilitySlotResponse,
    status_code=status.HTTP_201_CREATED,
)
def create_availability_slot(
    data: AvailabilitySlotCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user),
):
    return create_slot(db, current_user.id, data)


@router.patch(
    "/{slot_id}",
    response_model=AvailabilitySlotResponse,
    status_code=status.HTTP_200_OK,
)
def update_availability_slot(
    data: AvailabilitySlotUpdate,
    slot_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user),
):
    return update_slot(
        db,
        current_user.id,
        slot_id,
        data,
    )


@router.patch(
    "/{slot_id}/deactivate",
    response_model=AvailabilitySlotResponse,
    status_code=status.HTTP_200_OK,
)
def deactivate_availability_slot(
    slot_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user),
):
    return deactivate_slot(
        db,
        current_user.id,
        slot_id,
    )