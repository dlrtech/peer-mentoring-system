"""Admin denetimi: şikâyet inceleme, gerekçeli karar ve istatistikler (Faz 5, UC-7). Sorumlu: Mert.

Faz 2 kararı: şikâyet otomatik ceza üretmez; admin gerekçeli karar verir ve karar
şikâyet satırında denetim kaydı (audit log) olarak kalır. Verilen karar değiştirilemez.
"""

from datetime import datetime, timezone
from typing import get_args

from fastapi import HTTPException, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.models import Appointment, Complaint, MentorProfile, User
from app.schemas.admin import (
    AdminComplaintListResponse,
    AdminComplaintResponse,
    AdminStatsResponse,
    ComplaintDecision,
    ComplaintDecisionCreate,
    UserStats,
)
from app.schemas.appointment import UserSummary
from app.schemas.complaint import ComplaintStatus
from app.services.appointment import ALL_STATUSES as APPOINTMENT_STATUSES

COMPLAINT_STATUSES = get_args(ComplaintStatus)

NOT_FOUND = "Şikâyet bulunamadı."
ALREADY_DECIDED = "Bu şikâyet için zaten karar verilmiş."
OWN_COMPLAINT = "Taraf olduğunuz şikâyete karar veremezsiniz."


def _summary(user: User) -> UserSummary:
    return UserSummary(id=user.id, full_name=user.full_name)


def _to_response(complaint: Complaint) -> AdminComplaintResponse:
    decision = None
    if complaint.decided_by is not None:
        decision = ComplaintDecision(
            decided_by=_summary(complaint.decided_by),
            reason=complaint.decision_reason,
            decided_at=complaint.decided_at,
        )
    return AdminComplaintResponse(
        id=complaint.id,
        appointment_id=complaint.appointment_id,
        reporter=_summary(complaint.reporter),
        reported_user=_summary(complaint.reported),
        category=complaint.category,
        description=complaint.description,
        status=complaint.status,
        created_at=complaint.created_at,
        decision=decision,
    )


def list_complaints(db: Session, status_: str, limit: int, offset: int) -> AdminComplaintListResponse:
    """Seçilen durumdaki şikâyetler, eskiden yeniye (inceleme kuyruğu sırası)."""
    rows = db.scalars(
        select(Complaint)
        .where(Complaint.status == status_)
        .options(
            selectinload(Complaint.reporter),
            selectinload(Complaint.reported),
            selectinload(Complaint.decided_by),
        )
        .order_by(Complaint.created_at, Complaint.id)
        .offset(offset)
        .limit(limit + 1)
    ).all()
    return AdminComplaintListResponse(
        items=[_to_response(item) for item in rows[:limit]],
        limit=limit,
        offset=offset,
        has_more=len(rows) > limit,
    )


def decide_complaint(
    db: Session, admin: User, complaint_id: int, data: ComplaintDecisionCreate
) -> AdminComplaintResponse:
    # FOR UPDATE: aynı anda karar veren iki admin'den ikincisi 409 alır, karar üzerine yazılmaz.
    complaint = db.scalar(select(Complaint).where(Complaint.id == complaint_id).with_for_update())
    if complaint is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, NOT_FOUND)
    if admin.id in (complaint.reporter_user_id, complaint.reported_user_id):
        raise HTTPException(status.HTTP_403_FORBIDDEN, OWN_COMPLAINT)
    if complaint.status != "open":
        raise HTTPException(status.HTTP_409_CONFLICT, ALREADY_DECIDED)

    complaint.status = data.status
    complaint.decided_by_user_id = admin.id
    complaint.decision_reason = data.reason
    complaint.decided_at = datetime.now(timezone.utc)
    db.commit()
    db.refresh(complaint)
    return _to_response(complaint)


def _count_by_status(db: Session, model, statuses: tuple[str, ...]) -> dict[str, int]:
    rows = db.execute(select(model.status, func.count()).group_by(model.status)).all()
    counts = dict.fromkeys(statuses, 0)  # hiç kaydı olmayan durum da 0 olarak görünsün
    counts.update({row[0]: row[1] for row in rows})
    return counts


def get_stats(db: Session) -> AdminStatsResponse:
    # shortcut: kapatılmış hesaplar (#51, users.deleted_at) henüz develop'ta yok; o PR birleşince
    # kullanıcı sayılarından deleted_at IS NOT NULL olanlar düşülmeli.
    return AdminStatsResponse(
        users=UserStats(
            total=db.scalar(select(func.count()).select_from(User)),
            verified=db.scalar(select(func.count()).select_from(User).where(User.is_verified.is_(True))),
            mentors=db.scalar(select(func.count()).select_from(MentorProfile)),
        ),
        appointments=_count_by_status(db, Appointment, APPOINTMENT_STATUSES),
        complaints=_count_by_status(db, Complaint, COMPLAINT_STATUSES),
    )
