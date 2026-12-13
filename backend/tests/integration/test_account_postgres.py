"""Hesap kapatma eşzamanlılık testi: gerçek PostgreSQL (Faz 5, UC-1, QR-09). Sorumlu: Dilara.

Mert'in #51 incelemesi: hesap kapanırken gelen randevu talebi yalnız birim testlerde
deneniyordu; SQLite FOR UPDATE'i desteklemez. Bu test kilidin gerçekten çalıştığını gösterir.
Senaryo ve yardımcılar randevu motoru eşzamanlılık testlerinden alınır.
"""

import threading
import time

from fastapi import HTTPException
from sqlalchemy import select

from app.database import SessionLocal
from app.models import MentorAvailabilitySlot, User
from app.models.appointment import Appointment
from app.schemas.appointment import AppointmentCreate
from app.services.account import close_account
from app.services.appointment import create_appointment
from test_appointments_postgres import LOCK_SECONDS, world  # noqa: F401  (fixture)


def test_request_in_flight_while_mentor_closes_account_is_rejected(world):
    """Talep, mentörün slotunu kilitlemiş ve henüz commit etmemişken hesap kapatma başlar.

    Kapatma slot kilidini bekler; talep commit edilince kapatma onu görmeli ve reddetmelidir.
    Aksi halde kapanan hesapta bekleyen bir randevu kalırdı."""
    mentor = world.user("Mentor", mentor=True)
    mentee = world.user("Ogrenci")
    slot_id = world.slot(mentor, 0)

    holder = SessionLocal()
    holder.execute(
        select(MentorAvailabilitySlot.id).where(MentorAvailabilitySlot.id == slot_id).with_for_update()
    )
    request = Appointment(
        slot_id=slot_id, mentee_user_id=mentee, course_id=world.course.id, status="pending"
    )
    holder.add(request)
    holder.flush()

    finished = threading.Event()

    def closer():
        session = SessionLocal()
        try:
            close_account(session, session.get(User, mentor))
        finally:
            session.close()
            finished.set()

    thread = threading.Thread(target=closer)
    thread.start()
    time.sleep(LOCK_SECONDS)
    assert not finished.is_set()  # kapatma, talebin tuttuğu slot kilidini bekliyor

    holder.commit()
    request_id = request.id
    holder.close()
    thread.join(timeout=30)

    assert finished.is_set()
    assert world.status_of(request_id) == "rejected"
    assert world.active_count(mentor) == 0


def test_request_in_flight_while_mentee_closes_account_is_not_created(world):
    """Tuğba'nın #51 incelemesi: öğrenci hesabı kapanırken bekleyen kendi talebi.

    Talep slotu kilitleyip kullanıcı kilidini beklerken kapatma kullanıcı satırını tutar. Kapatma
    talebi göremez (henüz yok); kilit bırakılınca talep, hesabın kapandığını yeniden kontrol edip
    401 ile düşmeli. Aksi halde kapanan öğrenci adına bekleyen bir randevu oluşurdu."""
    mentor = world.user("Mentor", mentor=True)
    mentee = world.user("Ogrenci")
    slot_id = world.slot(mentor, 0)

    closer = SessionLocal()
    closer.execute(select(User.id).where(User.id == mentee).with_for_update())

    outcome = {}
    finished = threading.Event()

    def requester():
        session = SessionLocal()
        try:
            user = session.get(User, mentee)  # kapatmadan önceki hali (deleted_at boş)
            create_appointment(
                session, user, AppointmentCreate(slot_id=slot_id, course_id=world.course.id)
            )
            outcome["result"] = "ok"
        except HTTPException as exc:
            session.rollback()
            outcome["result"] = exc.status_code
        finally:
            session.close()
            finished.set()

    thread = threading.Thread(target=requester)
    thread.start()
    time.sleep(LOCK_SECONDS)
    assert not finished.is_set()  # talep, kapatmanın tuttuğu kullanıcı kilidini bekliyor

    close_account(closer, closer.get(User, mentee))
    closer.close()
    thread.join(timeout=30)

    assert finished.is_set()
    assert outcome["result"] == 401
    assert world.active_count(mentee) == 0
    assert world.active_count(mentor) == 0
