"""seed_demo_data betiği (sorumlu: Miraç). Canlı PostgreSQL ve seed_courses gerektirir.

Her test kendi transaction'ı içinde çalışır ve sonunda geri alınır; veritabanında iz bırakmaz.
"""

from datetime import datetime, timedelta
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

import app.models  # noqa: F401 (tüm modeller kayıtlı olsun)
from app.database import engine
from app.models import Course, User
from app.models.appointment import Appointment
from app.models.mentor import MentorProfile
from app.models.mentor_availability_slot import MentorAvailabilitySlot
from app.models.mentor_course import MentorCourse
from app.services.rating import rating_stats
from scripts.seed_demo_data import (
    DEMO_MENTORS,
    PAST_SESSIONS,
    SLOT_DAYS,
    TURKEY,
    seed_demo_data,
    slot_times,
)

NOW = datetime(2026, 12, 10, 9, 0, tzinfo=ZoneInfo("Europe/Istanbul"))


@pytest.fixture
def db():
    connection = engine.connect()
    transaction = connection.begin()
    session = Session(bind=connection, join_transaction_mode="create_savepoint", expire_on_commit=False)
    try:
        ensure_deniz(session)
        yield session
    finally:
        session.close()
        transaction.rollback()
        connection.close()


def ensure_deniz(db):
    """Puanlama demosundaki öğrenci seed_demo_users ile gelir; test veritabanında yoksa bu
    transaction içinde eklenir (test sonunda geri alınır)."""
    if db.scalar(select(User).where(User.email == "deniz@ornek.edu.tr")) is None:
        db.add(User(full_name="Deniz Kaya", email="deniz@ornek.edu.tr", password_hash="x", is_verified=True))
        db.flush()


def user_id(db, email):
    return db.scalar(select(User.id).where(User.email == email))


def mentor_stats(db, email):
    stats = rating_stats()
    row = db.execute(
        select(stats.c.average_rating, stats.c.review_count).where(stats.c.mentor_user_id == user_id(db, email))
    ).one_or_none()
    return (None, 0) if row is None else (row.average_rating, row.review_count)


def completed_sessions(db, mentor_email, mentee_email, course_code):
    return db.scalars(
        select(Appointment)
        .join(MentorAvailabilitySlot, MentorAvailabilitySlot.id == Appointment.slot_id)
        .join(Course, Course.id == Appointment.course_id)
        .where(
            MentorAvailabilitySlot.mentor_user_id == user_id(db, mentor_email),
            Appointment.mentee_user_id == user_id(db, mentee_email),
            Course.code == course_code,
            Appointment.status == "completed",
        )
    ).all()


def test_slot_times_starts_tomorrow_in_turkey_time():
    # 23:30 Türkiye saati: "yarın" Türkiye gününe göre hesaplanır.
    late = datetime(2026, 12, 10, 23, 30, tzinfo=TURKEY)
    times = list(slot_times([18], late))
    assert len(times) == SLOT_DAYS
    first_start, first_end = times[0]
    assert first_start.date().isoformat() == "2026-12-11"
    assert (first_start.hour, first_end.hour) == (18, 19)
    assert first_start.utcoffset().total_seconds() == 3 * 3600


def has_profile(db, email):
    user = db.scalar(select(User).where(User.email == email))
    return user is not None and db.scalar(
        select(MentorProfile).where(MentorProfile.user_id == user.id)
    ) is not None


def test_creates_verified_mentors_profiles_courses_and_slots(db):
    # Geliştiricinin veritabanında elle oluşturulmuş profil varsa (ör. Ayşe) ders listesi korunur.
    existing = {mentor["email"] for mentor in DEMO_MENTORS if has_profile(db, mentor["email"])}
    seed_demo_data(db, "DemoParola123", NOW)

    for mentor in DEMO_MENTORS:
        user = db.scalar(select(User).where(User.email == mentor["email"]))
        assert user is not None and user.is_verified
        profile = db.scalar(select(MentorProfile).where(MentorProfile.user_id == user.id))
        assert profile is not None
        if mentor["email"] in existing:
            continue
        grades = db.scalars(select(MentorCourse.letter_grade).where(MentorCourse.mentor_id == profile.id)).all()
        assert sorted(grades, key=str) == sorted([grade for _, grade in mentor["courses"]], key=str)
        slots = db.scalars(
            select(MentorAvailabilitySlot).where(MentorAvailabilitySlot.mentor_user_id == user.id)
        ).all()
        new_slots = [slot for slot in slots if slot.starts_at > NOW]
        assert len(new_slots) >= SLOT_DAYS * len(mentor["hours"])
        assert all(slot.is_active for slot in new_slots)


def test_second_run_adds_nothing(db):
    seed_demo_data(db, "DemoParola123", NOW)
    assert seed_demo_data(db, "DemoParola123", NOW) == {
        "users": 0,
        "profiles": 0,
        "slots": 0,
        "past_appointments": 0,
        "reviews": 0,
    }


def test_past_sessions_are_completed_in_the_past_and_reviewed_as_listed(db):
    seed_demo_data(db, "DemoParola123", NOW)
    for session in PAST_SESSIONS:
        (appointment,) = completed_sessions(db, session["mentor"], session["mentee"], session["course"])
        # Önceden yüklenmiş demo verisi yükleme günüyle hesaplanır; her durumda bitmiş olmalı.
        assert appointment.slot.ends_at <= datetime.now(TURKEY)
        assert appointment.completed_by_user_id == user_id(db, session["mentor"])
        if session["rating"] is None:
            assert appointment.review is None
        else:
            assert (appointment.review.rating, appointment.review.comment) == (session["rating"], session["comment"])


def test_fresh_database_gets_four_sessions_and_zeynep_shows_rounded_average(db):
    # Temiz demo veritabanında Zeynep'in yalnızca bu üç değerlendirmesi var: 5, 4, 5 → 4,67 → 4,5.
    # Ayşe'nin değerlendirmesi yok; Deniz sunumda ilkini canlı verir.
    if any(mentor_stats(db, email)[1] > 0 for email in ("zeynep@ornek.edu.tr", "dogrulanmis@ornek.edu.tr")):
        pytest.skip("Bu veritabanında demo mentörlerinin değerlendirmesi zaten var.")
    counts = seed_demo_data(db, "DemoParola123", NOW)
    assert (counts["past_appointments"], counts["reviews"]) == (4, 3)
    average, count = mentor_stats(db, "zeynep@ornek.edu.tr")
    assert (float(average), count) == (4.5, 3)
    assert mentor_stats(db, "dogrulanmis@ornek.edu.tr") == (None, 0)


def test_past_sessions_are_not_repeated_on_another_day(db):
    seed_demo_data(db, "DemoParola123", NOW)
    counts = seed_demo_data(db, "DemoParola123", NOW + timedelta(days=2))
    assert (counts["past_appointments"], counts["reviews"]) == (0, 0)


def test_missing_mentee_names_the_script_to_run(db):
    deniz = db.scalar(select(User).where(User.email == "deniz@ornek.edu.tr"))
    deniz.email = "baska@ornek.edu.tr"
    db.flush()
    with pytest.raises(RuntimeError, match="seed_demo_users"):
        seed_demo_data(db, "DemoParola123", NOW)


def test_existing_profile_is_left_untouched(db):
    seed_demo_data(db, "DemoParola123", NOW)
    user = db.scalar(select(User).where(User.email == DEMO_MENTORS[0]["email"]))
    profile = db.scalar(select(MentorProfile).where(MentorProfile.user_id == user.id))
    profile.bio = "Kullanıcının kendi yazdığı tanıtım"
    db.flush()
    seed_demo_data(db, "DemoParola123", NOW)
    db.refresh(profile)
    assert profile.bio == "Kullanıcının kendi yazdığı tanıtım"
