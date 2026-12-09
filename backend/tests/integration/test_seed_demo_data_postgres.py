"""seed_demo_data betiği (sorumlu: Miraç). Canlı PostgreSQL ve seed_courses gerektirir.

Her test kendi transaction'ı içinde çalışır ve sonunda geri alınır; veritabanında iz bırakmaz.
"""

from datetime import datetime
from zoneinfo import ZoneInfo

import pytest
from sqlalchemy import select
from sqlalchemy.orm import Session

import app.models  # noqa: F401 (tüm modeller kayıtlı olsun)
from app.database import engine
from app.models import User
from app.models.mentor import MentorProfile
from app.models.mentor_availability_slot import MentorAvailabilitySlot
from app.models.mentor_course import MentorCourse
from scripts.seed_demo_data import DEMO_MENTORS, SLOT_DAYS, TURKEY, seed_demo_data, slot_times

NOW = datetime(2026, 12, 10, 9, 0, tzinfo=ZoneInfo("Europe/Istanbul"))


@pytest.fixture
def db():
    connection = engine.connect()
    transaction = connection.begin()
    session = Session(bind=connection, join_transaction_mode="create_savepoint", expire_on_commit=False)
    try:
        yield session
    finally:
        session.close()
        transaction.rollback()
        connection.close()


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
    assert seed_demo_data(db, "DemoParola123", NOW) == {"users": 0, "profiles": 0, "slots": 0}


def test_existing_profile_is_left_untouched(db):
    seed_demo_data(db, "DemoParola123", NOW)
    user = db.scalar(select(User).where(User.email == DEMO_MENTORS[0]["email"]))
    profile = db.scalar(select(MentorProfile).where(MentorProfile.user_id == user.id))
    profile.bio = "Kullanıcının kendi yazdığı tanıtım"
    db.flush()
    seed_demo_data(db, "DemoParola123", NOW)
    db.refresh(profile)
    assert profile.bio == "Kullanıcının kendi yazdığı tanıtım"
