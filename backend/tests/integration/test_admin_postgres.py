"""Admin kararı eşzamanlılık testi: gerçek PostgreSQL (Faz 5, UC-7). Sorumlu: Mert.

İki admin aynı şikâyete aynı anda karar verirse ikincisi ilk kararın üzerine yazmamalı.
decide_complaint şikâyet satırını FOR UPDATE ile kilitler; kilit olmadan ikinci istek
eski 'open' durumunu okuyup ilk kararı ezer (mutasyon kontrolüyle doğrulandı).
"""

import threading
import time
from datetime import datetime, timezone

from fastapi import HTTPException
from sqlalchemy import delete, select

from app.database import SessionLocal
from app.models import Complaint, User
from app.schemas.admin import ComplaintDecisionCreate
from app.services.admin import decide_complaint
from test_appointments_postgres import LOCK_SECONDS, world  # noqa: F401  (fixture)


def test_second_decision_waits_and_does_not_overwrite(world):
    mentor = world.user("Mentor", mentor=True)
    mentee = world.user("Ogrenci")
    first_admin, second_admin = world.user("AdminBir"), world.user("AdminIki")
    appointment_id = world.pending(world.slot(mentor, 0), mentee)
    complaint = Complaint(appointment_id=appointment_id, reporter_user_id=mentee,
                          reported_user_id=mentor, category="spam", description="eşzamanlılık testi")
    complaint_id = world._add(complaint).id

    try:
        # Birinci admin kararı decide_complaint ile aynı kilitle yazar, commit etmeden bekler.
        holder = SessionLocal()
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
            finally:
                session.close()

        thread = threading.Thread(target=worker)
        thread.start()
        time.sleep(LOCK_SECONDS)
        holder.commit()
        holder.close()
        thread.join(timeout=30)

        assert result.get("value") == 409
        world.db.rollback()
        saved = world.db.get(Complaint, complaint_id)
        assert (saved.status, saved.decided_by_user_id) == ("resolved", first_admin)
    finally:
        world.db.rollback()
        world.db.execute(delete(Complaint).where(Complaint.id == complaint_id))
        world.db.commit()
