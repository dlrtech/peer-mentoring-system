"""Mentör aramasında puan: gerçek PostgreSQL (Faz 5). Sorumlu: Yusuf.

PostgreSQL AVG() sonucunu NUMERIC (Python Decimal) döndürür; SQLite float döndürür.
Bu test, yanıtın sayı olarak döndüğünü ve ondalıklı min_rating eşiğinin ham ortalamaya
gerçek veritabanında da doğru uygulandığını doğrular.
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


def test_average_is_float_and_threshold_uses_raw_value(world):
    mentee = world.user("Ogrenci")
    reviewed_mentor(world, "Uc", [5, 4, 4], mentee)      # 4.333...
    reviewed_mentor(world, "Bes", [4, 5], mentee)        # 4.5
    world.user("Puansiz", mentor=True)

    everyone = search(world, mentee)
    assert isinstance(everyone["Uc"][0], float)
    assert everyone["Uc"] == (pytest.approx(13 / 3), 3)
    assert everyone["Bes"] == (4.5, 2)
    assert everyone["Puansiz"] == (None, 0)

    assert set(search(world, mentee, min_rating=4.35)) == {"Bes"}
    assert set(search(world, mentee, min_rating=4.5)) == {"Bes"}
    assert set(search(world, mentee, min_rating=4.0)) == {"Uc", "Bes"}
