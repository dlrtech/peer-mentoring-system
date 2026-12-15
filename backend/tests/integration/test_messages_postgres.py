"""Mesaj gönderme eşzamanlılık testleri: gerçek PostgreSQL (Faz 5, §19). Sorumlu: Yusuf.

Mesaj gönderme, durum geçişleriyle aynı kilitleri aynı sırada alır (slot → kullanıcılar →
randevu) ve kuralları kilitten sonra güncel satırla kontrol eder. Her test, başka bir
bağlantı kilidi tutup değişikliği commit etmeden beklerken mesaj göndermeyi başlatır;
kilit bırakılınca gönderme yeni durumu görmelidir (#35'te Tuğba'nın bulduğu "kontrol
kilitten önce" sorununun mesajlaşmadaki karşılığı).
"""

import threading
import time
from datetime import datetime, timezone

import pytest
from fastapi import HTTPException
from sqlalchemy import delete, func, select

from app.database import SessionLocal
from app.models import Appointment, AppointmentMessage, User, UserBlock
from app.models.mentor_availability_slot import MentorAvailabilitySlot
from app.schemas.message import MessageCreate
from app.services.message import send_message
from test_appointments_postgres import LOCK_SECONDS, World


@pytest.fixture
def world():
    w = World()
    try:
        yield w
    finally:
        w.db.rollback()
        appointment_ids = select(Appointment.id).where(Appointment.slot_id.in_(w.slots))
        w.db.execute(delete(AppointmentMessage).where(AppointmentMessage.appointment_id.in_(appointment_ids)))
        w.db.commit()
        w.cleanup()


def approved_appointment(world):
    mentor = world.user("Mentor", mentor=True)
    mentee = world.user("Ogrenci")
    appointment_id = world.pending(world.slot(mentor, 0), mentee)
    world.db.get(Appointment, appointment_id).status = "approved"
    world.db.commit()
    return mentor, mentee, appointment_id


def message_count(world, appointment_id):
    world.db.rollback()
    return world.db.scalar(
        select(func.count()).select_from(AppointmentMessage).where(AppointmentMessage.appointment_id == appointment_id)
    )


def send_while_change_in_flight(sender_id, appointment_id, change):
    """`change(holder)` başka bir bağlantıda kilitleri alıp değişikliği yapar ve commit
    etmeden bekler; bu sırada mesaj gönderilir. Sonra değişiklik commit edilir."""
    holder = SessionLocal()
    result = {}
    try:
        change(holder)
        holder.flush()

        def worker():
            session = SessionLocal()
            try:
                send_message(session, session.get(User, sender_id), appointment_id, MessageCreate(body="Merhaba"))
                result["value"] = "ok"
            except HTTPException as exc:
                session.rollback()
                result["value"] = exc.status_code
            except Exception as exc:  # beklenmeyen hata assert mesajında görünsün
                session.rollback()
                result["value"] = repr(exc)
            finally:
                session.close()

        thread = threading.Thread(target=worker)
        thread.start()
        time.sleep(LOCK_SECONDS)
        assert thread.is_alive(), "gönderme kilidi beklemeliydi"
        holder.commit()
        thread.join(timeout=30)
    finally:
        holder.rollback()
        holder.close()
    return result.get("value")


def lock_users(session, *user_ids):
    for user_id in sorted(user_ids):
        session.execute(select(User.id).where(User.id == user_id).with_for_update())


def test_message_sees_block_committed_while_waiting_for_lock(world):
    mentor, mentee, appointment_id = approved_appointment(world)

    def block(holder):  # block_user ile aynı kilitler
        lock_users(holder, mentor, mentee)
        holder.add(UserBlock(blocker_user_id=mentor, blocked_user_id=mentee))

    assert send_while_change_in_flight(mentee, appointment_id, block) == 403
    assert message_count(world, appointment_id) == 0


def test_message_sees_cancel_committed_while_waiting_for_lock(world):
    mentor, mentee, appointment_id = approved_appointment(world)

    def cancel(holder):  # transition ile aynı sıra: slot → kullanıcılar → randevu
        slot_id = holder.get(Appointment, appointment_id).slot_id
        holder.execute(select(MentorAvailabilitySlot.id).where(MentorAvailabilitySlot.id == slot_id).with_for_update())
        lock_users(holder, mentor, mentee)
        appointment = holder.execute(
            select(Appointment).where(Appointment.id == appointment_id).with_for_update()
        ).scalar_one()
        appointment.status = "cancelled"

    assert send_while_change_in_flight(mentor, appointment_id, cancel) == 409
    assert message_count(world, appointment_id) == 0


def test_message_from_account_closed_while_waiting_is_rejected(world):
    mentor, mentee, appointment_id = approved_appointment(world)

    def close(holder):  # close_account kullanıcı satırlarını kilitleyip hesabı kapatır
        lock_users(holder, mentor, mentee)
        holder.get(User, mentee).deleted_at = datetime.now(timezone.utc)

    assert send_while_change_in_flight(mentee, appointment_id, close) == 401
    assert message_count(world, appointment_id) == 0


def test_message_is_stored_when_nothing_changes(world):
    """Kontrol: aynı düzenekte değişiklik yoksa mesaj kaydedilir (testler boşuna geçmiyor)."""
    mentor, mentee, appointment_id = approved_appointment(world)

    def hold_only(holder):
        lock_users(holder, mentor, mentee)

    assert send_while_change_in_flight(mentee, appointment_id, hold_only) == "ok"
    assert message_count(world, appointment_id) == 1
