"""Şikâyet kaydı (Faz 4, docs/api-contract.md §22). Sorumlu: Mert.

Şikâyet yalnızca randevunun tarafları arasında ve randevu durumundan bağımsız açılır
(seans bitmeden de). Otomatik ceza veya bildirim üretmez; şikâyet edilen kişiye haber
verilmez. Admin incelemesi Faz 5'te eklenir.
"""

from fastapi import HTTPException, status
from sqlalchemy import select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.models.complaint import Complaint
from app.models.user import User
from app.schemas.appointment import UserSummary
from app.schemas.complaint import ComplaintCreate, ComplaintListResponse, ComplaintResponse
from app.services.block import other_party


def _to_response(complaint: Complaint) -> ComplaintResponse:
    return ComplaintResponse(
        id=complaint.id,
        appointment_id=complaint.appointment_id,
        reported_user=UserSummary(
            id=complaint.reported.id, full_name=complaint.reported.full_name
        ),
        category=complaint.category,
        description=complaint.description,
        status=complaint.status,
        created_at=complaint.created_at,
    )


def create_complaint(
    db: Session, user: User, appointment_id: int, data: ComplaintCreate
) -> ComplaintResponse:
    complaint = Complaint(
        appointment_id=appointment_id,
        reporter_user_id=user.id,
        reported_user_id=other_party(db, user.id, appointment_id),
        category=data.category,
        description=data.description,
    )
    db.add(complaint)
    try:
        db.commit()
    except IntegrityError:
        db.rollback()
        raise HTTPException(
            status.HTTP_409_CONFLICT, "Bu randevu için zaten şikâyet oluşturdunuz."
        )
    db.refresh(complaint)
    return _to_response(complaint)


def list_my_complaints(db: Session, user: User) -> ComplaintListResponse:
    complaints = db.scalars(
        select(Complaint)
        .options(selectinload(Complaint.reported))
        .where(Complaint.reporter_user_id == user.id)
        .order_by(Complaint.created_at.desc(), Complaint.id.desc())
    ).all()
    return ComplaintListResponse(items=[_to_response(item) for item in complaints])
