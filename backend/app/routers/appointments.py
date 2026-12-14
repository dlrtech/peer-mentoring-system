"""Randevu uç noktaları (Faz 4, docs/api-contract.md §18). Sorumlu: Yusuf."""

from datetime import datetime
from typing import Literal

from fastapi import APIRouter, Depends, Path, Query, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.schemas.appointment import (
    AppointmentCreate,
    AppointmentListResponse,
    AppointmentResponse,
    SlotSummary,
)
from app.security.dependencies import get_verified_user
from app.services.appointment import (
    create_appointment,
    get_appointment,
    list_appointments,
    list_available_slots,
    parse_instant,
    parse_statuses,
    transition,
    validate_time_range,
)

router = APIRouter(prefix="/appointments", tags=["Appointments"])
slots_router = APIRouter(prefix="/mentors", tags=["Appointments"])


@slots_router.get(
    "/{mentor_id}/available-slots",
    response_model=list[SlotSummary],
    status_code=status.HTTP_200_OK,
)
def get_available_slots(
    mentor_id: int = Path(gt=0),
    available_from: datetime | None = Query(default=None),
    available_to: datetime | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user),
):
    start, end = validate_time_range(available_from, available_to)
    return list_available_slots(db, mentor_id, start, end, current_user.id)


@router.post(
    "",
    response_model=AppointmentResponse,
    status_code=status.HTTP_201_CREATED,
)
def request_appointment(
    data: AppointmentCreate,
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user),
):
    return create_appointment(db, current_user, data)


@router.get(
    "",
    response_model=AppointmentListResponse,
    status_code=status.HTTP_200_OK,
)
def get_my_appointments(
    role: Literal["mentor", "mentee", "all"] = Query(default="all"),
    status_filter: str | None = Query(default=None, alias="status"),
    limit: int = Query(default=20, ge=1, le=50),
    offset: int = Query(default=0, ge=0),
    starts_from: datetime | None = Query(default=None),
    ends_after: datetime | None = Query(default=None),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user),
):
    statuses = parse_statuses(status_filter)
    return list_appointments(
        db,
        current_user,
        role,
        statuses,
        limit,
        offset,
        starts_from=parse_instant(starts_from),
        ends_after=parse_instant(ends_after),
    )


@router.get(
    "/{appointment_id}",
    response_model=AppointmentResponse,
    status_code=status.HTTP_200_OK,
)
def get_one_appointment(
    appointment_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user),
):
    return get_appointment(db, current_user, appointment_id)


def _transition_endpoint(action: str):
    def endpoint(
        appointment_id: int = Path(gt=0),
        db: Session = Depends(get_db),
        current_user: User = Depends(get_verified_user),
    ):
        return transition(db, current_user, appointment_id, action)

    endpoint.__name__ = f"{action}_appointment"
    return endpoint


for _action in ("approve", "reject", "cancel", "complete"):
    router.add_api_route(
        f"/{{appointment_id}}/{_action}",
        _transition_endpoint(_action),
        methods=["PATCH"],
        response_model=AppointmentResponse,
        status_code=status.HTTP_200_OK,
    )
