"""Admin uç noktaları (Faz 5, UC-7, docs/api-contract.md §24). Sorumlu: Mert.

Tüm uçlar get_admin_user ister: giriş yok 401, doğrulanmamış veya admin değil 403.
"""

from fastapi import APIRouter, Depends, Path, Query
from sqlalchemy.orm import Session

from app.database import get_db
from app.models.user import User
from app.schemas.admin import (
    AdminComplaintListResponse,
    AdminComplaintResponse,
    AdminMessageListResponse,
    AdminStatsResponse,
    ComplaintDecisionCreate,
)
from app.schemas.complaint import ComplaintStatus
from app.security.dependencies import get_admin_user
from app.services.admin import (
    decide_complaint,
    get_stats,
    list_complaint_messages,
    list_complaints,
)

router = APIRouter(prefix="/admin", tags=["Admin"])


@router.get("/complaints", response_model=AdminComplaintListResponse)
def get_complaints(
    status: ComplaintStatus = Query(default="open"),
    limit: int = Query(default=20, ge=1, le=50),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    _admin: User = Depends(get_admin_user),
):
    return list_complaints(db, status, limit, offset)


@router.get("/complaints/{complaint_id}/messages", response_model=AdminMessageListResponse)
def get_complaint_messages(
    complaint_id: int = Path(gt=0),
    limit: int = Query(default=50, ge=1, le=100),
    offset: int = Query(default=0, ge=0),
    db: Session = Depends(get_db),
    _admin: User = Depends(get_admin_user),
):
    return list_complaint_messages(db, complaint_id, limit, offset)


@router.post("/complaints/{complaint_id}/decision", response_model=AdminComplaintResponse)
def post_decision(
    data: ComplaintDecisionCreate,
    complaint_id: int = Path(gt=0),
    db: Session = Depends(get_db),
    admin: User = Depends(get_admin_user),
):
    return decide_complaint(db, admin, complaint_id, data)


@router.get("/stats", response_model=AdminStatsResponse)
def get_admin_stats(
    db: Session = Depends(get_db),
    _admin: User = Depends(get_admin_user),
):
    return get_stats(db)
