"""Engelleme (Faz 4, docs/api-contract.md §21). Sorumlu: Mert.

Engelleme çift yönlü uygulanır: taraflardan biri diğerini engellediyse aralarında yeni
randevu talebi, bekleyen talebin onayı ve yeni mesaj yapılamaz (randevu motoru ve
mesajlaşma ensure_not_blocked() çağırır). Mevcut randevular otomatik iptal edilmez.
Kontrol, iki kullanıcı satırı kilitlendikten sonra yapılmalıdır; block_user da aynı
satırları kilitler, böylece eşzamanlı talep ile engelleme arasında kontrol kaçmaz.
"""

from fastapi import HTTPException, status
from sqlalchemy import and_, exists, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.models.appointment import Appointment
from app.models.mentor_availability_slot import MentorAvailabilitySlot
from app.models.user import User
from app.models.user_block import UserBlock
from app.schemas.appointment import UserSummary
from app.schemas.block import BlockListResponse, BlockResponse

APPOINTMENT_NOT_FOUND = "Randevu bulunamadı."
# Kimin kimi engellediği açığa çıkmasın diye iki yön için aynı metin.
BLOCKED = "Bu kullanıcıyla yeni randevu veya mesaj oluşturulamaz."


def other_party(db: Session, user_id: int, appointment_id: int) -> int:
    """Randevunun karşı tarafının kimliği. Randevu yoksa veya kullanıcı taraf değilse 404."""
    row = db.execute(
        select(Appointment.mentee_user_id, MentorAvailabilitySlot.mentor_user_id)
        .join(MentorAvailabilitySlot, MentorAvailabilitySlot.id == Appointment.slot_id)
        .where(Appointment.id == appointment_id)
    ).first()
    if row is None or user_id not in row:
        raise HTTPException(status.HTTP_404_NOT_FOUND, APPOINTMENT_NOT_FOUND)
    mentee_id, mentor_id = row
    return mentor_id if mentee_id == user_id else mentee_id


def is_blocked_between(db: Session, user_a: int, user_b: int) -> bool:
    return db.scalar(
        select(
            exists().where(
                or_(
                    and_(UserBlock.blocker_user_id == user_a, UserBlock.blocked_user_id == user_b),
                    and_(UserBlock.blocker_user_id == user_b, UserBlock.blocked_user_id == user_a),
                )
            )
        )
    )


def blocked_by_viewer(viewer_id: int, target_user_id):
    """Görüntüleyenin kendi engellediği kullanıcı mı (arama ve boş saat filtresi için).

    Yalnız bu yön filtrelenir: kişi kimi engellediğini zaten bilir. Karşı taraf onu
    engellediyse mentör görünmeye devam eder ve talep 403 alır; aksi hâlde kimin
    engellediği arama sonucundan anlaşılırdı."""
    return exists().where(
        UserBlock.blocker_user_id == viewer_id,
        UserBlock.blocked_user_id == target_user_id,
    )


def ensure_not_blocked(db: Session, user_a: int, user_b: int) -> None:
    if is_blocked_between(db, user_a, user_b):
        raise HTTPException(status.HTTP_403_FORBIDDEN, BLOCKED)


def _to_response(block: UserBlock) -> BlockResponse:
    return BlockResponse(
        user=UserSummary(id=block.blocked.id, full_name=block.blocked.full_name),
        created_at=block.created_at,
    )


def _lock_pair(db: Session, user_a: int, user_b: int) -> None:
    """Randevu motorundaki _lock_users ile aynı satırlar, aynı sıra (id artan).

    Eklemedeki yabancı anahtar kontrolü de iki kullanıcı satırını FOR KEY SHARE ile
    kilitler ve talep/onayla zaten sıraya sokar; ama o kilitler sütun sırasıyla alınır.
    Burada önce id sırasıyla kilitlemek, motorla ters sırada kilitlenip deadlock
    oluşmasını önler. appointment.py bu modülü import ettiği için oradaki fonksiyon
    kullanılmadı (döngüsel import)."""
    for user_id in sorted((user_a, user_b)):
        db.execute(select(User.id).where(User.id == user_id).with_for_update())


def block_user(db: Session, user: User, appointment_id: int) -> BlockResponse:
    blocked_user_id = other_party(db, user.id, appointment_id)
    _lock_pair(db, user.id, blocked_user_id)
    block = UserBlock(blocker_user_id=user.id, blocked_user_id=blocked_user_id)
    db.add(block)
    try:
        db.commit()
    except IntegrityError:
        # uq_user_blocks_pair: zaten engellenmiş (eşzamanlı iki istek dahil).
        db.rollback()
        raise HTTPException(status.HTTP_409_CONFLICT, "Bu kullanıcı zaten engellenmiş.")
    db.refresh(block)
    return _to_response(block)


def list_blocks(db: Session, user: User) -> BlockListResponse:
    blocks = db.scalars(
        select(UserBlock)
        .options(selectinload(UserBlock.blocked))
        .where(UserBlock.blocker_user_id == user.id)
        .order_by(UserBlock.created_at.desc(), UserBlock.id.desc())
    ).all()
    return BlockListResponse(items=[_to_response(block) for block in blocks])


def unblock_user(db: Session, user: User, blocked_user_id: int) -> None:
    block = db.scalar(
        select(UserBlock).where(
            UserBlock.blocker_user_id == user.id,
            UserBlock.blocked_user_id == blocked_user_id,
        )
    )
    if block is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "Engelleme bulunamadı.")
    db.delete(block)
    db.commit()
