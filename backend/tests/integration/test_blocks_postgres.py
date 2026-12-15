"""Engelleme eşzamanlılık testleri: gerçek PostgreSQL (Faz 4, #43). Sorumlu: Mert.

Yusuf'un #43 incelemesi: engel kontrolü kullanıcı kilitlerinden önce yapılırsa, talep
veya onay kilidi beklerken oluşan engelleme kaçabilir. Bu testler engelleme işlemi
kilidi tutarken talep/onayı başlatır; kilit bırakılınca talep/onay engeli görmelidir.
Senaryolar ve yardımcılar randevu motoru eşzamanlılık testlerinden alınır.
"""

import threading

from fastapi import HTTPException
from sqlalchemy import select

from app.database import SessionLocal
from app.models import User, UserBlock
from app.schemas.appointment import AppointmentCreate
from app.services.appointment import create_appointment, transition
from app.services.block import block_user
from test_appointments_postgres import wait_for_lock_wait, world  # noqa: F401  (fixture)


def run_while_block_in_flight(blocker_id, blocked_id, action):
    """Engellemeyi block_user ile aynı kilitlerle başlatır ve commit etmeden bekler;
    bu sırada action başka bir bağlantıda çalışır. Sonra engelleme commit edilir."""
    holder = SessionLocal()
    for user_id in sorted((blocker_id, blocked_id)):
        holder.execute(select(User.id).where(User.id == user_id).with_for_update())
    holder.add(UserBlock(blocker_user_id=blocker_id, blocked_user_id=blocked_id))
    holder.flush()
    result = {}

    def worker():
        session = SessionLocal()
        try:
            action(session)
            result["value"] = "ok"
        except HTTPException as exc:
            session.rollback()
            result["value"] = exc.status_code
        except Exception as exc:
            session.rollback()
            result["value"] = repr(exc)
        finally:
            session.close()

    thread = threading.Thread(target=worker)
    thread.start()
    wait_for_lock_wait(holder)
    holder.commit()  # engelleme kesinleşir, kilitler bırakılır
    holder.close()
    thread.join(timeout=30)
    return result.get("value")


def test_request_sees_block_committed_while_waiting_for_lock(world):
    mentor = world.user("Mentor", mentor=True)
    mentee = world.user("Ogrenci")
    slot_id = world.slot(mentor, 0)

    def request_slot(session):
        create_appointment(session, session.get(User, mentee),
                           AppointmentCreate(slot_id=slot_id, course_id=world.course.id))

    assert run_while_block_in_flight(mentee, mentor, request_slot) == 403
    assert world.active_count(mentor) == 0


def test_approve_sees_block_committed_while_waiting_for_lock(world):
    mentor = world.user("Mentor", mentor=True)
    mentee = world.user("Ogrenci")
    appointment_id = world.pending(world.slot(mentor, 0), mentee)

    def approve(session):
        transition(session, session.get(User, mentor), appointment_id, "approve")

    assert run_while_block_in_flight(mentee, mentor, approve) == 403
    assert world.status_of(appointment_id) == "pending"


def test_block_waits_for_in_flight_request(world):
    """Süren bir talep/onay kullanıcı satırını kilitlerken engelleme tamamlanmaz.

    Not: Bunu açık kilit (_lock_pair) olmadan da yabancı anahtar kontrolünün FOR KEY SHARE
    kilidi sağlar; mutasyon kontrolünde _lock_pair kaldırılınca bu test geçmeye devam etti.
    _lock_pair'in işi kilit sırasıdır (deadlock önlemi), bkz. services/block.py."""
    mentor = world.user("Mentor", mentor=True)
    mentee = world.user("Ogrenci")
    appointment_id = world.pending(world.slot(mentor, 0), mentee)

    holder = SessionLocal()
    holder.execute(select(User.id).where(User.id == mentee).with_for_update())
    done = threading.Event()

    def worker():
        session = SessionLocal()
        try:
            block_user(session, session.get(User, mentee), appointment_id)
        finally:
            session.close()
            done.set()

    thread = threading.Thread(target=worker)
    thread.start()
    wait_for_lock_wait(holder)
    assert not done.is_set()  # kilit tutulurken engelleme tamamlanmıyor
    holder.rollback()
    holder.close()
    thread.join(timeout=30)

    check = SessionLocal()
    assert check.scalar(select(UserBlock.id).where(UserBlock.blocker_user_id == mentee)) is not None
    check.close()
