"""Mentör aramasında puan: gerçek PostgreSQL (Faz 5, §13.1). Sorumlu: Yusuf.

PostgreSQL ROUND(AVG()) sonucunu NUMERIC (Python Decimal) döndürür; SQLite float döndürür.
Bu test yanıtın sayı olarak döndüğünü, yarım yıldız yuvarlamasının (4.25 → 4.5: NUMERIC'te
yarım yukarı; double precision'da yarım çifte olup 4.0 verebilirdi) ve 3 değerlendirme
eşiğinin gerçek veritabanında da aynı çalıştığını ve min_rating'in gösterilen değere
uygulandığını doğrular.
"""

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import delete, select

from app.database import SessionLocal
from app.models import Appointment, AppointmentReview, User
from app.routers.search import search_mentors
from test_appointments_postgres import World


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


def reviewed_mentor(world, name, ratings, mentee):
    mentor = world.user(name, mentor=True)
    base = datetime.now(timezone.utc) - timedelta(days=5)
    for index, rating in enumerate(ratings):
        appointment_id = world.pending(world.slot_at(mentor, base - timedelta(hours=2 * index)), mentee)
        world.db.get(Appointment, appointment_id).status = "completed"
        world.db.add(AppointmentReview(appointment_id=appointment_id, rating=rating))
    world.db.commit()
    return mentor


def search(world, viewer, min_rating=None):
    session = SessionLocal()
    try:
        results = search_mentors(
            course_name=world.course.name,
            available_from=None,
            available_to=None,
            min_rating=min_rating,
            db=session,
            current_user=session.get(User, viewer),
        )
        # Aynı ada sahip başka testlerin dersleri karışmasın: yalnız bu dünyanın mentörleri.
        mine = {world.db.get(User, user_id).full_name for user_id in world.users}
        return {r.full_name: (r.average_rating, r.review_count) for r in results if r.full_name in mine}
    finally:
        session.close()


def test_rounded_average_threshold_and_filter_on_postgres(world):
    mentee = world.user("Ogrenci")
    reviewed_mentor(world, "Dort", [5, 4, 4, 4], mentee)     # 4.25 → 4.5
    reviewed_mentor(world, "Bes", [5, 5, 4, 5, 5], mentee)   # 4.8 → 5.0
    reviewed_mentor(world, "Iki", [5, 5], mentee)          # eşik altı
    world.user("Puansiz", mentor=True)

    everyone = search(world, mentee)
    assert isinstance(everyone["Dort"][0], float)
    assert everyone == {
        "Dort": (4.5, 4),
        "Bes": (5.0, 5),
        "Iki": (None, 2),
        "Puansiz": (None, 0),
    }

    assert set(search(world, mentee, min_rating=4.5)) == {"Dort", "Bes"}  # ham 4.25 değil, 4.5
    assert set(search(world, mentee, min_rating=4.51)) == {"Bes"}
    assert set(search(world, mentee, min_rating=1)) == {"Dort", "Bes"}    # eşik altı ve puansız yok
