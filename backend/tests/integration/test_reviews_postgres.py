"""Puanlama ve Yorum (Faz 5, docs/api-contract.md §25) PostgreSQL Entegrasyon Testleri.

Tuğba'nın Review modeli ve migration'ı develop dalına merge edildiğinde çalıştırılacaktır.
"""

from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException
from sqlalchemy import select

from app.database import SessionLocal
from app.models import User
from app.models.appointment import Appointment
from app.models.mentor_availability_slot import MentorAvailabilitySlot
from app.models.review import Review
from app.schemas.review import ReviewCreate
from app.services.account import close_account
from app.services.review import create_review, list_mentor_reviews
from test_appointments_postgres import run_concurrently, world  # noqa: F401


def _make_completed_appointment(world, *, day_offset: int = -2) -> tuple[int, int, int]:
    """Tamamlanmış bir randevu oluşturur; (mentor_id, mentee_id, appointment_id) döner."""
    mentor_id = world.user("Mentor", mentor=True)
    mentee_id = world.user("Ogrenci")
    now = datetime.now(timezone.utc)

    with SessionLocal() as db:
        slot = MentorAvailabilitySlot(
            mentor_user_id=mentor_id,
            starts_at=now + timedelta(days=day_offset),
            ends_at=now + timedelta(days=day_offset, hours=1),
        )
        db.add(slot)
        db.flush()
        appt = Appointment(
            slot_id=slot.id,
            course_id=world.course.id,
            mentee_user_id=mentee_id,
            status="completed",
            completed_at=now + timedelta(days=day_offset, hours=1),
        )
        db.add(appt)
        db.commit()
        return mentor_id, mentee_id, appt.id


def test_concurrent_duplicate_reviews_only_one_succeeds_in_postgres(world):
    """Aynı randevuya eşzamanlı iki POST isteği geldiğinde PostgreSQL tekil kısıtı
    yalnızca birine 201 verir, diğerini 409 Conflict ile reddeder."""
    _, mentee_id, appt_id = _make_completed_appointment(world)

    def attempt(rating: int):
        with SessionLocal() as db:
            mentee = db.get(User, mentee_id)
            return create_review(
                db,
                mentee,
                appt_id,
                ReviewCreate(rating=rating, comment=f"Puan {rating}"),
            )

    outcomes = run_concurrently(lambda: attempt(5), lambda: attempt(4))
    successes = [o for o in outcomes if not isinstance(o, Exception)]
    conflicts = [o for o in outcomes if isinstance(o, HTTPException) and o.status_code == 409]

    assert len(successes) == 1
    assert len(conflicts) == 1

    with SessionLocal() as db:
        rows = db.scalars(select(Review).where(Review.appointment_id == appt_id)).all()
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
        review = db.scalar(select(Review).where(Review.appointment_id == appt_id))
        assert review is not None
        assert review.rating == 5
        assert review.comment is None

        mentor_profile = db.get(User, mentor_id).mentor_profile
        listed = list_mentor_reviews(db, mentor_profile.id)
        assert len(listed.items) == 1
        assert listed.items[0].rating == 5
        assert listed.items[0].comment is None
