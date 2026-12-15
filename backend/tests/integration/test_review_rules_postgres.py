"""Değerlendirme kuralı eşzamanlılık testleri: gerçek PostgreSQL (Faz 5). Sorumlu: Yusuf.

load_reviewable(), Hilal'in değerlendirme uç noktasının çağıracağı ortak kuraldır. Burada
uç nokta yerine "kuralı çağır + kaydı ekle + commit" taklit edilir. Her test, başka bir
bağlantı kilidi tutup değişikliği commit etmeden beklerken değerlendirmeyi başlatır;
kilit bırakılınca değerlendirme güncel durumu görmelidir.
"""

import threading
import time
from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException
from sqlalchemy import delete, func, select

from app.database import SessionLocal
from app.models import Appointment, AppointmentReview, User
from app.services.appointment import ALREADY_REVIEWED, load_reviewable
from test_appointments_postgres import LOCK_SECONDS, World


@pytest.fixture
def world():
    w = World()
    try:
        yield w
    finally:
        w.db.rollback()
        appointment_ids = select(Appointment.id).where(Appointment.slot_id.in_(w.slots))
        w.db.execute(delete(AppointmentReview).where(AppointmentReview.appointment_id.in_(appointment_ids)))
        w.db.commit()
        w.cleanup()


def finished_appointment(world, status_):
    """Dün biten, verilen durumda randevu: (mentör, öğrenci, randevu)."""
    mentor = world.user("Mentor", mentor=True)
    mentee = world.user("Ogrenci")
    starts = datetime.now(timezone.utc) - timedelta(days=1)
    appointment_id = world.pending(world.slot_at(mentor, starts), mentee)
    world.db.get(Appointment, appointment_id).status = status_
    world.db.commit()
    return mentor, mentee, appointment_id


def review_count(world, appointment_id):
    world.db.rollback()
    return world.db.scalar(
        select(func.count()).select_from(AppointmentReview).where(AppointmentReview.appointment_id == appointment_id)
    )


def review(session, mentee_id, appointment_id, rating=5):
    """Hilal'in uç noktasının yapacağı iş: ortak kural, kayıt, commit."""
    appointment = load_reviewable(session, session.get(User, mentee_id), appointment_id)
    session.add(AppointmentReview(appointment_id=appointment.id, rating=rating))
    session.commit()


def review_while_change_in_flight(mentee_id, appointment_id, change):
    """`change(holder)` başka bir bağlantıda kilitleri alıp değişikliği yapar ve commit
    etmeden bekler; bu sırada değerlendirme başlatılır. Sonra değişiklik commit edilir."""
    holder = SessionLocal()
    result = {}
    try:
        change(holder)
        holder.flush()

        def worker():
            session = SessionLocal()
            try:
                review(session, mentee_id, appointment_id)
                result["value"] = "ok"
            except HTTPException as exc:
                session.rollback()
                result["value"] = (exc.status_code, exc.detail)
            except Exception as exc:  # ör. UNIQUE ihlali: kural kilitten önce okunmuş demektir
                session.rollback()
                result["value"] = repr(exc)
            finally:
                session.close()

        thread = threading.Thread(target=worker)
        thread.start()
        time.sleep(LOCK_SECONDS)
        assert thread.is_alive(), "değerlendirme kilidi beklemeliydi"
        holder.commit()
        thread.join(timeout=30)
    finally:
        holder.rollback()
        holder.close()
    return result.get("value")


def test_second_concurrent_review_gets_409_not_integrity_error(world):
    """İlk değerlendirme kilidi tutarken gelen ikinci istek, kilit bırakılınca ilkini görür
    ve 409 alır; UNIQUE kısıtına çarpıp 500'e dönüşmez."""
    _, mentee, appointment_id = finished_appointment(world, "completed")

    def first_review(holder):
        appointment = load_reviewable(holder, holder.get(User, mentee), appointment_id)
        holder.add(AppointmentReview(appointment_id=appointment.id, rating=4))

    assert review_while_change_in_flight(mentee, appointment_id, first_review) == (409, ALREADY_REVIEWED)
    assert review_count(world, appointment_id) == 1


def test_review_from_account_closed_while_waiting_is_rejected(world):
    """#58 koordinasyon notu: hesap kapatma öğrencinin yorumlarını kendi transaction'ında
    siler; onunla yarışan değerlendirme kilitten sonra kapalı hesabı görüp 401 almalı."""
    mentor, mentee, appointment_id = finished_appointment(world, "completed")

    def close(holder):  # close_account kullanıcı satırlarını kilitleyip hesabı kapatır
        for user_id in sorted((mentor, mentee)):
            holder.execute(select(User.id).where(User.id == user_id).with_for_update())
        holder.get(User, mentee).deleted_at = datetime.now(timezone.utc)

    assert review_while_change_in_flight(mentee, appointment_id, close)[0] == 401
    assert review_count(world, appointment_id) == 0


def test_mentor_closed_while_waiting_opens_review_of_finished_approved(world):
    """Mentör kilit beklenirken hesabını kapatırsa, bitmiş onaylı randevu kilitten sonra
    güncel mentör satırıyla değerlendirilebilir olur (mentör yeniden okunur)."""
    mentor, mentee, appointment_id = finished_appointment(world, "approved")

    def close_mentor(holder):
        for user_id in sorted((mentor, mentee)):
            holder.execute(select(User.id).where(User.id == user_id).with_for_update())
        holder.get(User, mentor).deleted_at = datetime.now(timezone.utc)

    assert review_while_change_in_flight(mentee, appointment_id, close_mentor) == "ok"
    assert review_count(world, appointment_id) == 1
