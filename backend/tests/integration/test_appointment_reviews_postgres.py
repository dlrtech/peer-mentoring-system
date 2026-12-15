
import pytest
from sqlalchemy import Integer, delete, insert, inspect, text
from sqlalchemy.exc import IntegrityError

from app.database import SessionLocal, engine
from test_appointments_postgres import world  # noqa: F401
from app.models import Appointment, AppointmentReview, User
from app.services.account import close_account


@pytest.fixture(autouse=True)
def require_review_table():
    if not inspect(engine).has_table("appointment_reviews"):
        pytest.skip("Değerlendirme migration'ı henüz uygulanmadı.")


@pytest.fixture
def review_context(world):
    mentor_id = world.user("ReviewMentor", mentor=True)
    mentee_id = world.user("ReviewMentee")

    appointment_ids = []

    for start in (0, 60, 120):
        slot_id = world.slot(mentor_id, start)
        appointment = world._add(
            Appointment(
                slot_id=slot_id,
                mentee_user_id=mentee_id,
                course_id=world.course.id,
                status="completed",
            )
        )
        appointment_ids.append(appointment.id)

    yield {
        "world": world,
        "mentor_id": mentor_id,
        "mentee_id": mentee_id,
        "appointment_ids": appointment_ids,
    }

    db = SessionLocal()
    try:
        db.execute(
            delete(AppointmentReview).where(
                AppointmentReview.appointment_id.in_(appointment_ids)
            )
        )
        db.commit()
    finally:
        db.close()


def test_review_persists_with_appointment_relationships(review_context):
    appointment_id = review_context["appointment_ids"][0]

    db = SessionLocal()
    try:
        db.add(
            AppointmentReview(
                appointment_id=appointment_id,
                rating=5,
                comment="Çok faydalı bir görüşmeydi.",
            )
        )
        db.commit()

        appointment = db.get(Appointment, appointment_id)

        assert appointment.review.rating == 5
        assert appointment.review.comment == "Çok faydalı bir görüşmeydi."
        assert appointment.mentee_user_id == review_context["mentee_id"]
        assert appointment.slot.mentor_user_id == review_context["mentor_id"]
        assert appointment.review.created_at is not None
    finally:
        db.close()


def test_postgres_accepts_optional_comment(review_context):
    appointment_id = review_context["appointment_ids"][0]

    db = SessionLocal()
    try:
        db.add(
            AppointmentReview(
                appointment_id=appointment_id,
                rating=4,
                comment=None,
            )
        )
        db.commit()

        review = db.query(AppointmentReview).filter_by(
            appointment_id=appointment_id
        ).one()

        assert review.comment is None
    finally:
        db.close()


def test_postgres_rejects_second_review_for_same_appointment(review_context):
    appointment_id = review_context["appointment_ids"][0]

    db = SessionLocal()
    try:
        db.add(AppointmentReview(appointment_id=appointment_id, rating=5))
        db.commit()

        db.add(AppointmentReview(appointment_id=appointment_id, rating=4))

        with pytest.raises(IntegrityError):
            db.commit()

        db.rollback()
    finally:
        db.close()


@pytest.mark.parametrize("rating", [1, 2, 3, 4, 5])
def test_postgres_accepts_valid_rating_values(review_context, rating):
    appointment_id = review_context["appointment_ids"][0]

    db = SessionLocal()
    try:
        db.execute(
            text(
                "INSERT INTO appointment_reviews "
                "(appointment_id, rating, comment) "
                "VALUES (:appointment_id, :rating, NULL)"
            ),
            {"appointment_id": appointment_id, "rating": rating},
        )
        db.commit()

        saved = db.query(AppointmentReview).filter_by(
            appointment_id=appointment_id
        ).one()
        assert saved.rating == rating
    finally:
        db.close()


def test_postgres_rating_column_uses_integer_type():
    columns = inspect(engine).get_columns("appointment_reviews")
    rating_column = next(
        column for column in columns if column["name"] == "rating"
    )

    assert isinstance(rating_column["type"], Integer)


@pytest.mark.parametrize(
    ("rating", "comment"),
    [
        (0, None),
        (6, None),
        (5, ""),
        (5, "   "),
        (5, "\t\n"),
        (5, "\r\n\t"),
        (5, "\u00a0"),
        (5, " başında boşluk"),
        (5, "sonunda boşluk "),
        (5, "\x1c"),
        (5, "\x1cyorum"),
        (5, "yorum\x1c"),
        (5, "\x1d"),
        (5, "\x1dyorum"),
        (5, "yorum\x1d"),
        (5, "\x1e"),
        (5, "\x1eyorum"),
        (5, "yorum\x1e"),
        (5, "\x1f"),
        (5, "\x1fyorum"),
        (5, "yorum\x1f"),
        (5, "\u0085"),
        (5, "\u0085yorum"),
        (5, "yorum\u0085"),
        (5, "x" * 1001),
    ],
)
def test_postgres_check_constraints_reject_invalid_values(
    review_context, rating, comment
):
    appointment_id = review_context["appointment_ids"][0]

    db = SessionLocal()
    try:
        with pytest.raises(IntegrityError):
            db.execute(
                text(
                    "INSERT INTO appointment_reviews "
                    "(appointment_id, rating, comment) "
                    "VALUES (:appointment_id, :rating, :comment)"
                ),
                {
                    "appointment_id": appointment_id,
                    "rating": rating,
                    "comment": comment,
                },
            )
            db.commit()

        db.rollback()
    finally:
        db.close()


def test_postgres_accepts_exactly_1000_characters(review_context):
    appointment_id = review_context["appointment_ids"][0]

    db = SessionLocal()
    try:
        db.execute(
            insert(AppointmentReview).values(
                appointment_id=appointment_id,
                rating=5,
                comment="x" * 1000,
            )
        )
        db.commit()
    finally:
        db.close()


def test_postgres_rejects_1001_characters(review_context):
    appointment_id = review_context["appointment_ids"][0]

    db = SessionLocal()
    try:
        with pytest.raises(IntegrityError):
            db.execute(
                insert(AppointmentReview).values(
                    appointment_id=appointment_id,
                    rating=5,
                    comment="x" * 1001,
                )
            )
            db.commit()

        db.rollback()
    finally:
        db.close()


def test_postgres_prevents_deleting_appointment_with_review(review_context):
    appointment_id = review_context["appointment_ids"][0]

    db = SessionLocal()
    try:
        db.add(
            AppointmentReview(
                appointment_id=appointment_id,
                rating=5,
            )
        )
        db.commit()

        appointment = db.get(Appointment, appointment_id)
        db.delete(appointment)

        with pytest.raises(IntegrityError):
            db.commit()

        db.rollback()

        assert db.get(Appointment, appointment_id) is not None
        assert db.query(AppointmentReview).filter_by(
            appointment_id=appointment_id
        ).one() is not None
    finally:
        db.close()


def test_postgres_closing_mentee_preserves_rating_and_clears_review_comment(
    review_context,
):
    appointment_id = review_context["appointment_ids"][0]
    mentee_id = review_context["mentee_id"]

    db = SessionLocal()
    try:
        db.add(
            AppointmentReview(
                appointment_id=appointment_id,
                rating=5,
                comment="Değerlendirme yorumu korunmadan temizlenmeli.",
            )
        )
        db.commit()

        mentee = db.get(User, mentee_id)
        close_account(db, mentee)

        review = db.query(AppointmentReview).filter_by(
            appointment_id=appointment_id
        ).one()

        assert review.rating == 5
        assert review.comment is None
    finally:
        db.close()


def test_postgres_closing_mentor_preserves_review_comment(review_context):
    appointment_id = review_context["appointment_ids"][0]
    mentor_id = review_context["mentor_id"]

    db = SessionLocal()
    try:
        db.add(
            AppointmentReview(
                appointment_id=appointment_id,
                rating=4,
                comment="Öğrencinin yorumu korunmalı.",
            )
        )
        db.commit()

        mentor = db.get(User, mentor_id)
        close_account(db, mentor)

        review = db.query(AppointmentReview).filter_by(
            appointment_id=appointment_id
        ).one()

        assert review.rating == 4
        assert review.comment == "Öğrencinin yorumu korunmalı."
    finally:
        db.close()
