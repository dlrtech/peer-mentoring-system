"""Admin kararı: gerçek PostgreSQL üzerinde eşzamanlılık ve CHECK kısıtı (Faz 5, UC-7). Sorumlu: Mert.

İki admin aynı şikâyete aynı anda karar verirse ikincisi ilk kararın üzerine yazmamalı.
decide_complaint şikâyet satırını FOR UPDATE ile kilitler; kilit olmadan ikinci istek
eski 'open' durumunu okuyup ilk kararı ezer (mutasyon kontrolüyle doğrulandı).
ck_complaint_decision yarım kaydedilmiş kararı (alanlardan biri boş) veritabanında reddeder.
make_admin kullanıcı satırını kilitler; eşzamanlı kapatılan hesap admin yapılamaz.
"""

import threading
import time
from datetime import datetime, timezone

import pytest
from fastapi import HTTPException
from sqlalchemy import delete, select
from sqlalchemy.exc import IntegrityError

from app.database import SessionLocal
from app.models import Complaint, User
from app.schemas.admin import ComplaintDecisionCreate
from app.services.account import close_account
from app.services.admin import decide_complaint
from scripts.make_admin import make_admin
from test_appointments_postgres import LOCK_SECONDS, world  # noqa: F401  (fixture)


def test_second_decision_waits_and_does_not_overwrite(world):
    mentor = world.user("Mentor", mentor=True)
    mentee = world.user("Ogrenci")
    first_admin, second_admin = world.user("AdminBir"), world.user("AdminIki")
    appointment_id = world.pending(world.slot(mentor, 0), mentee)
    complaint = Complaint(appointment_id=appointment_id, reporter_user_id=mentee,
                          reported_user_id=mentor, category="spam", description="eşzamanlılık testi")
    complaint_id = world._add(complaint).id

    holder = SessionLocal()
    try:
        # Birinci admin kararı decide_complaint ile aynı kilitle yazar, commit etmeden bekler.
        row = holder.scalar(select(Complaint).where(Complaint.id == complaint_id).with_for_update())
        row.status, row.decided_by_user_id = "resolved", first_admin
        row.decision_reason, row.decided_at = "Birinci adminin kararı.", datetime.now(timezone.utc)
        holder.flush()
        result = {}

        def worker():
            session = SessionLocal()
            try:
                decide_complaint(session, session.get(User, second_admin), complaint_id,
                                 ComplaintDecisionCreate(status="dismissed", reason="İkinci adminin kararı."))
                result["value"] = "ok"
            except HTTPException as exc:
                session.rollback()
                result["value"] = exc.status_code
            except Exception as exc:  # noqa: BLE001  beklenmeyen hata assert'te görünsün
                session.rollback()
                result["value"] = repr(exc)
            finally:
                session.close()

        thread = threading.Thread(target=worker)
        thread.start()
        time.sleep(LOCK_SECONDS)
        assert thread.is_alive(), f"ikinci karar kilidi beklemedi: {result}"
        holder.commit()
        thread.join(timeout=30)

        assert result.get("value") == 409
        world.db.rollback()
        saved = world.db.get(Complaint, complaint_id)
        assert (saved.status, saved.decided_by_user_id) == ("resolved", first_admin)
    finally:
        holder.rollback()
        holder.close()  # kilit bırakılmazsa aşağıdaki DELETE bekleyip testi asardı
        world.db.rollback()
        world.db.execute(delete(Complaint).where(Complaint.id == complaint_id))
        world.db.commit()


NOW = datetime.now(timezone.utc)


@pytest.mark.parametrize(
    "status, with_admin, reason, decided_at",
    [
        ("resolved", True, "Gerekçeli karar metni.", None),  # karar tarihi eksik
        ("dismissed", True, None, NOW),  # gerekçe eksik
        ("resolved", False, "Gerekçeli karar metni.", NOW),  # karar veren eksik
        ("open", False, "Açık şikâyette gerekçe olmaz.", None),  # açıkken karar alanı dolu
    ],
)
def test_partial_decision_is_rejected_by_check(world, status, with_admin, reason, decided_at):
    mentor = world.user("Mentor", mentor=True)
    mentee = world.user("Ogrenci")
    admin = world.user("Admin")
    appointment_id = world.pending(world.slot(mentor, 0), mentee)
    world.db.add(Complaint(
        appointment_id=appointment_id, reporter_user_id=mentee, reported_user_id=mentor,
        category="spam", description="kısıt testi", status=status,
        decided_by_user_id=admin if with_admin else None, decision_reason=reason, decided_at=decided_at,
    ))
    with pytest.raises(IntegrityError, match="ck_complaint_decision"):
        world.db.flush()
    world.db.rollback()


def test_make_admin_waits_for_account_closing_and_rejects_closed_account(world):
    """Tuğba'nın #52 bulgusu: kapatma kullanıcı kilidini tutarken make_admin başlar.

    Kilit olmadan make_admin hesabı aktif okur ve kapatma commit ettikten sonra is_admin=True
    yazardı (kapatılmış hesapta admin yetkisi). Kilitle bekler ve kapatılmış hesabı reddeder."""
    user_id = world.user("KapanacakAdmin")
    email = world.db.get(User, user_id).email
    result = {}

    def promoter():
        session = SessionLocal()
        try:
            make_admin(session, email)
            result["value"] = "admin yapıldı"
        except SystemExit as exc:
            session.rollback()
            result["value"] = str(exc)
        except Exception as exc:  # noqa: BLE001  beklenmeyen hata assert'te görünsün
            session.rollback()
            result["value"] = repr(exc)
        finally:
            session.close()

    thread = threading.Thread(target=promoter)

    def start_promoter_while_locked():
        # close_account kilitleri aldıktan sonra, commit etmeden önce çağırır.
        thread.start()
        time.sleep(LOCK_SECONDS)
        assert thread.is_alive(), f"make_admin kullanıcı kilidini beklemedi: {result}"

    closer = SessionLocal()
    try:
        close_account(closer, closer.get(User, user_id), recheck=start_promoter_while_locked)
    finally:
        closer.close()
    thread.join(timeout=30)

    assert result.get("value") in ("Kapatılmış hesap admin yapılamaz.", f"Kullanıcı bulunamadı: {email}")
    world.db.rollback()
    saved = world.db.get(User, user_id)
    assert saved.deleted_at is not None and saved.is_admin is False
