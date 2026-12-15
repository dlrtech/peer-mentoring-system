"""Randevu motoru eşzamanlılık testleri: gerçek PostgreSQL (Faz 4, #35). Sorumlu: Yusuf.

SQLite FOR UPDATE desteklemediği için bu davranış birim testlerinde denenemez.
Her senaryoda iki ayrı bağlantı, iki ayrı thread'de bir Barrier ile aynı anda başlar;
kilitler doğru çalışıyorsa işlemlerden yalnızca biri başarılı olur, diğeri 409 alır.
Yarışın şansa bağlı kalmaması için her senaryo yeni kullanıcılarla 5 kez tekrarlanır.

Diğer bağlantının görebilmesi için test verisi commit'lenir ve her senaryonun sonunda silinir.
"""

import threading
import time
from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest
from fastapi import HTTPException
from sqlalchemy import delete, func, or_, select, text

import app.models  # noqa: F401  (tüm modellerin yüklenmesi için)
from app.database import SessionLocal
from app.models import Course, MentorCourse, MentorProfile, Notification, User
from app.models.appointment import Appointment
from app.models.mentor_availability_slot import MentorAvailabilitySlot
from app.schemas.appointment import AppointmentCreate
from app.services.appointment import create_appointment, transition

REPEATS = 5
BASE = datetime(2031, 3, 10, 10, 0, tzinfo=timezone.utc)


class World:
    """Bir senaryonun oluşturduğu kayıtları tutar ve sonunda siler."""

    def __init__(self):
        self.users, self.profiles, self.slots, self.courses = [], [], [], []
        self.db = SessionLocal()
        self.course = self._add(Course(code=f"IT-{uuid4().hex[:10]}", name="Eşzamanlılık Testi"))
        self.courses.append(self.course.id)

    def _add(self, obj):
        self.db.add(obj)
        self.db.commit()
        self.db.refresh(obj)
        return obj

    def user(self, name, mentor=False):
        user = self._add(User(
            full_name=name, email=f"{name.lower()}-{uuid4().hex}@test.edu.tr",
            password_hash="x", is_verified=True,
        ))
        self.users.append(user.id)
        if mentor:
            profile = self._add(MentorProfile(user_id=user.id, bio="test", department="YM"))
            self.profiles.append(profile.id)
            self._add(MentorCourse(mentor_id=profile.id, course_id=self.course.id))
        return user.id

    def slot(self, mentor_id, start_minutes, minutes=60):
        start = BASE + timedelta(minutes=start_minutes)
        slot = self._add(MentorAvailabilitySlot(
            mentor_user_id=mentor_id, starts_at=start, ends_at=start + timedelta(minutes=minutes),
        ))
        self.slots.append(slot.id)
        return slot.id

    def slot_at(self, mentor_id, starts_at, minutes=60):
        slot = self._add(MentorAvailabilitySlot(
            mentor_user_id=mentor_id, starts_at=starts_at,
            ends_at=starts_at + timedelta(minutes=minutes),
        ))
        self.slots.append(slot.id)
        return slot.id

    def pending(self, slot_id, mentee_id):
        """Servisi atlayarak doğrudan bekleyen talep yazar (yalnız test kurulumu için)."""
        return self._add(Appointment(
            slot_id=slot_id, mentee_user_id=mentee_id, course_id=self.course.id, status="pending",
        )).id

    def status_of(self, appointment_id):
        self.db.rollback()
        return self.db.scalar(select(Appointment.status).where(Appointment.id == appointment_id))

    def active_count(self, user_id):
        return self.db.scalar(
            select(func.count()).select_from(Appointment).join(Appointment.slot).where(
                Appointment.status.in_(("pending", "approved")),
                or_(Appointment.mentee_user_id == user_id,
                    MentorAvailabilitySlot.mentor_user_id == user_id),
            )
        )

    def cleanup(self):
        db = self.db
        db.rollback()
        appointment_ids = select(Appointment.id).where(Appointment.slot_id.in_(self.slots))
        db.execute(delete(Notification).where(or_(
            Notification.appointment_id.in_(appointment_ids),
            Notification.recipient_user_id.in_(self.users),
        )))
        db.execute(delete(Appointment).where(Appointment.slot_id.in_(self.slots)))
        db.execute(delete(MentorAvailabilitySlot).where(MentorAvailabilitySlot.id.in_(self.slots)))
        db.execute(delete(MentorCourse).where(MentorCourse.mentor_id.in_(self.profiles)))
        db.execute(delete(MentorProfile).where(MentorProfile.id.in_(self.profiles)))
        db.execute(delete(Course).where(Course.id.in_(self.courses)))
        db.execute(delete(User).where(User.id.in_(self.users)))
        db.commit()
        db.close()


@pytest.fixture
def world():
    w = World()
    try:
        yield w
    finally:
        w.cleanup()


def run_concurrently(*actions):
    """Her işlemi kendi oturumunda, aynı anda başlatır. Sonuç: 'ok', HTTP kodu veya hata."""
    barrier = threading.Barrier(len(actions))
    results = [None] * len(actions)

    def worker(index, action):
        session = SessionLocal()
        try:
            barrier.wait(timeout=10)
            action(session)
            results[index] = "ok"
        except HTTPException as exc:
            session.rollback()
            results[index] = exc.status_code
        except Exception as exc:  # kilitlenme vb. beklenmeyen hatalar testi düşürsün
            session.rollback()
            results[index] = repr(exc)
        finally:
            session.close()

    threads = [threading.Thread(target=worker, args=(i, a)) for i, a in enumerate(actions)]
    for t in threads:
        t.start()
    for t in threads:
        t.join(timeout=30)
    return results


def request(user_id, slot_id, course_id):
    def action(session):
        create_appointment(session, session.get(User, user_id),
                           AppointmentCreate(slot_id=slot_id, course_id=course_id))
    return action


@pytest.mark.parametrize("attempt", range(REPEATS))
def test_same_slot_concurrent_requests_only_one_succeeds(world, attempt):
    mentor = world.user("Mentor", mentor=True)
    a, b = world.user("OgrenciA"), world.user("OgrenciB")
    slot = world.slot(mentor, 0)

    results = run_concurrently(request(a, slot, world.course.id), request(b, slot, world.course.id))

    assert sorted(map(str, results)) == ["409", "ok"]
    assert world.active_count(mentor) == 1


@pytest.mark.parametrize("attempt", range(REPEATS))
def test_cross_slot_shared_person_concurrent_requests_only_one_succeeds(world, attempt):
    # X'in 10:00-11:00 slotuna Z talep açarken, X de öğrenci olarak Y'nin
    # çakışan 10:30-11:30 slotuna talep açıyor. Ortak kişi X; slotlar farklı.
    x, y = world.user("X", mentor=True), world.user("Y", mentor=True)
    z = world.user("Z")
    slot_x, slot_y = world.slot(x, 0), world.slot(y, 30)

    results = run_concurrently(request(z, slot_x, world.course.id), request(x, slot_y, world.course.id))

    assert sorted(map(str, results)) == ["409", "ok"]
    assert world.active_count(x) == 1


@pytest.mark.parametrize("attempt", range(REPEATS))
def test_same_mentee_concurrent_requests_to_overlapping_slots_only_one_succeeds(world, attempt):
    # Aynı öğrenci, iki farklı mentörün çakışan slotlarına aynı anda talep açıyor
    # (çift rezervasyon girişimi).
    m1, m2 = world.user("Mentor1", mentor=True), world.user("Mentor2", mentor=True)
    p = world.user("P")
    slot_1, slot_2 = world.slot(m1, 0), world.slot(m2, 30)

    results = run_concurrently(request(p, slot_1, world.course.id), request(p, slot_2, world.course.id))

    assert sorted(map(str, results)) == ["409", "ok"]
    assert world.active_count(p) == 1


# --- Kilit beklenirken geçen zaman (Tuğba'nın #35 incelemesi) -----------------------

LOCK_SECONDS = 3      # kilidin tutulduğu süre
STARTS_IN_SECONDS = 2  # slot, kilit bırakılmadan önce başlar
LOCK_WAIT_TIMEOUT = 10  # wait_for_lock_wait'in en fazla bekleyeceği süre


def wait_for_lock_wait(holder, timeout=LOCK_WAIT_TIMEOUT):
    """Başka bir bağlantı `holder`'ın tuttuğu bir kilidi gerçekten bekleyene kadar bekler;
    beklemezse testi düşürür (Tuğba'nın #59 incelemesi). `sleep` + `thread.is_alive()` yalnızca
    thread'in bitmediğini gösterir, kilitte beklediğini değil. PostgreSQL'e `holder`'ın
    engellediği bir bağlantı (`pg_blocking_pids`) olup olmadığı sorulur."""
    holder_pid = holder.scalar(text("SELECT pg_backend_pid()"))
    probe = SessionLocal()  # holder'ın işlemi açık; soru ayrı bağlantıdan sorulur
    try:
        deadline = time.monotonic() + timeout
        while time.monotonic() < deadline:
            blocked = probe.scalar(
                text("SELECT count(*) FROM pg_stat_activity WHERE :pid = ANY(pg_blocking_pids(pid))"),
                {"pid": holder_pid},
            )
            probe.rollback()  # pg_stat_activity işlem boyunca aynı anlık görüntüyü döner
            if blocked:
                return
            time.sleep(0.05)
    finally:
        probe.close()
    raise AssertionError(f"{timeout} sn içinde hiçbir bağlantı holder'ın (pid {holder_pid}) kilidini beklemedi")


def test_wait_for_lock_wait_fails_when_nobody_waits():
    """Yardımcının kendisi: kilidi bekleyen bağlantı yoksa sessizce geçmez, testi düşürür."""
    holder = SessionLocal()
    try:
        holder.execute(select(func.now()))  # açık işlem, ama kimse beklemiyor
        with pytest.raises(AssertionError, match="kilidini beklemedi"):
            wait_for_lock_wait(holder, timeout=0.5)
    finally:
        holder.rollback()
        holder.close()


def run_while_user_locked(locked_user_id, action):
    """locked_user_id satırını başka bir bağlantıda kilitler, işlemi başlatır;
    işlem kilidi beklerken slot başlar, sonra kilit bırakılır. Sonucu döner."""
    holder = SessionLocal()
    holder.execute(select(User.id).where(User.id == locked_user_id).with_for_update())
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
    time.sleep(LOCK_SECONDS)  # işlem kilitte beklerken slot başlar
    holder.rollback()  # kilidi bırak
    holder.close()
    thread.join(timeout=30)
    return result.get("value")


def test_approve_rechecks_start_time_after_waiting_for_lock(world):
    mentor = world.user("Mentor", mentor=True)
    mentee = world.user("Ogrenci")
    starts_at = datetime.now(timezone.utc) + timedelta(seconds=STARTS_IN_SECONDS)
    appointment_id = world.pending(world.slot_at(mentor, starts_at), mentee)

    def approve(session):
        transition(session, session.get(User, mentor), appointment_id, "approve")

    assert run_while_user_locked(mentee, approve) == 409
    assert world.status_of(appointment_id) == "pending"


def test_request_rechecks_start_time_after_waiting_for_lock(world):
    mentor = world.user("Mentor", mentor=True)
    mentee = world.user("Ogrenci")
    starts_at = datetime.now(timezone.utc) + timedelta(seconds=STARTS_IN_SECONDS)
    slot_id = world.slot_at(mentor, starts_at)

    def request_slot(session):
        create_appointment(session, session.get(User, mentee),
                           AppointmentCreate(slot_id=slot_id, course_id=world.course.id))

    assert run_while_user_locked(mentee, request_slot) == 409
    assert world.active_count(mentor) == 0
