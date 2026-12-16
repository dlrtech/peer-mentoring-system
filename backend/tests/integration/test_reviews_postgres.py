"""Puanlama ve Yorum (Faz 5, docs/api-contract.md §25) PostgreSQL Entegrasyon Testleri. Sorumlu: Hilal."""

from datetime import datetime, timedelta, timezone

import pytest
from sqlalchemy import delete, select, text

from app.database import SessionLocal
from app.models import User
from app.models.appointment import Appointment
from app.models.appointment_review import AppointmentReview
from app.schemas.review import ReviewCreate
from app.services.account import close_account
from app.services.review import create_review, list_mentor_reviews
from test_appointments_postgres import World, run_concurrently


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


def _make_completed_appointment(world: World, *, day_offset: int = -2) -> tuple[int, int, int]:
    """Tamamlanmış bir randevu oluşturur; (mentor_id, mentee_id, appointment_id) döner."""
    mentor_id = world.user("Mentor", mentor=True)
    mentee_id = world.user("Ogrenci")
    now = datetime.now(timezone.utc)
    slot_id = world.slot_at(mentor_id, now + timedelta(days=day_offset))

    appt = Appointment(
        slot_id=slot_id,
        course_id=world.course.id,
        mentee_user_id=mentee_id,
        status="completed",
        completed_at=now + timedelta(days=day_offset, hours=1),
    )
    world.db.add(appt)
    world.db.commit()
    return mentor_id, mentee_id, appt.id


def test_concurrent_duplicate_reviews_only_one_succeeds_in_postgres(world):
    """Aynı randevuya eşzamanlı iki POST isteği geldiğinde PostgreSQL kilitleri ve tekil kısıtı
    yalnızca birine başarı ('ok') verir, diğerini 409 Conflict ile reddeder."""
    _, mentee_id, appt_id = _make_completed_appointment(world)

    def attempt(rating: int):
        def _action(session):
            mentee = session.get(User, mentee_id)
            create_review(
                session,
                mentee,
                appt_id,
                ReviewCreate(rating=rating, comment=f"Puan {rating}"),
            )

        return _action

    outcomes = run_concurrently(attempt(5), attempt(4))
    assert sorted(str(x) for x in outcomes) == ["409", "ok"]

    with SessionLocal() as db:
        rows = db.scalars(select(AppointmentReview).where(AppointmentReview.appointment_id == appt_id)).all()
        assert len(rows) == 1


def test_close_account_anonymizes_review_comment_in_postgres(world):
    """Öğrenci hesabını kapattığında PostgreSQL üzerinde yorum metni NULL yapılır,
    sayısal puan ise korunur."""
    mentor_id, mentee_id, appt_id = _make_completed_appointment(world)

    with SessionLocal() as db:
        mentee = db.get(User, mentee_id)
        create_review(
            db,
            mentee,
            appt_id,
            ReviewCreate(rating=5, comment="Hesap kapanınca silinecek yorum"),
        )
        close_account(db, mentee)

    with SessionLocal() as db:
        review = db.scalar(select(AppointmentReview).where(AppointmentReview.appointment_id == appt_id))
        assert review is not None
        assert review.rating == 5
        assert review.comment is None

        mentor_profile = db.get(User, mentor_id).mentor_profile
        listed = list_mentor_reviews(db, mentor_profile.id, limit=20, offset=0)
        assert listed.items == []


def test_list_mentor_reviews_groups_months_in_utc_regardless_of_session_timezone(world):
    """Oturum saat dilimi Europe/Istanbul olsa da ay gruplaması, yanıttaki ay etiketi gibi
    UTC'ye göre yapılır: 30 Kasım 22:30 UTC (İstanbul'da 1 Aralık 01:30) yorumu Kasım
    grubunda kalır."""
    mentor_id = world.user("Mentor", mentor=True)
    now = datetime.now(timezone.utc)
    reviews = [
        ("Zaman yonetimi Aralikta", datetime(2026, 12, 10, 12, 0, tzinfo=timezone.utc)),
        ("Ayin sinirinda yazilan yorum", datetime(2026, 11, 30, 22, 30, tzinfo=timezone.utc)),
        ("Ornek sorular Kasim ortasinda", datetime(2026, 11, 15, 12, 0, tzinfo=timezone.utc)),
    ]
    for index, (comment, created_at) in enumerate(reviews):
        mentee_id = world.user(f"Ogrenci{index}")
        slot_id = world.slot_at(mentor_id, now - timedelta(days=index + 2))
        appt = Appointment(
            slot_id=slot_id,
            course_id=world.course.id,
            mentee_user_id=mentee_id,
            status="completed",
            completed_at=now - timedelta(days=index + 2) + timedelta(hours=1),
        )
        world.db.add(appt)
        world.db.flush()
        world.db.add(AppointmentReview(appointment_id=appt.id, rating=5, comment=comment, created_at=created_at))
    world.db.commit()

    with SessionLocal() as db:
        db.execute(text("SET TIME ZONE 'Europe/Istanbul'"))
        mentor_profile = db.get(User, mentor_id).mentor_profile
        listed = list_mentor_reviews(db, mentor_profile.id, limit=20, offset=0)
        db.rollback()

    assert [(item.created_at, item.comment) for item in listed.items] == [
        ("2026-12", "Zaman yonetimi Aralikta"),
        ("2026-11", "Ayin sinirinda yazilan yorum"),
        ("2026-11", "Ornek sorular Kasim ortasinda"),
    ]
