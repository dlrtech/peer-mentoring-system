"""Bildirim oluşturma (Faz 4, docs/api-contract.md §16). Sorumlu: Yusuf.

Bildirimler, olayı yaratan işlemle aynı transaction içinde eklenir; commit'i çağıran
servis yapar. Böylece işlem geri alınırsa bildirim de oluşmaz.
"""

from sqlalchemy.orm import Session

from app.models.notification import Notification
from app.models.user import User


def add_notification(
    db: Session,
    *,
    recipient_user_id: int,
    actor: User,
    notification_type: str,
    message: str,
    appointment_id: int | None = None,
) -> None:
    # İşlemi yapan kullanıcıya bildirim gönderilmez.
    if recipient_user_id == actor.id:
        return

    db.add(
        Notification(
            recipient_user_id=recipient_user_id,
            actor_user_id=actor.id,
            appointment_id=appointment_id,
            notification_type=notification_type,
            message=message,
        )
    )
