"""Şikâyet uç noktaları (Faz 4, docs/api-contract.md §22). Sorumlu: Mert."""

from fastapi import APIRouter, Depends, Path, status
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.schemas.complaint import ComplaintCreate, ComplaintListResponse, ComplaintResponse
from app.security.dependencies import get_verified_user
from app.services.complaint import create_complaint, list_my_complaints

router = APIRouter(tags=["Complaints"])


@router.post(
    "/appointments/{appointment_id}/complaints",
    response_model=ComplaintResponse,
    status_code=status.HTTP_201_CREATED,
)
def report_appointment(
    data: ComplaintCreate,
    appointment_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user),
):
    return create_complaint(db, current_user, appointment_id, data)


@router.get("/complaints", response_model=ComplaintListResponse, status_code=status.HTTP_200_OK)
def get_my_complaints(
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user),
):
    return list_my_complaints(db, current_user)
