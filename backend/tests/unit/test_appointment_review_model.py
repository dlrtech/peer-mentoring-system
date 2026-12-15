
import pytest
from sqlalchemy import text
from sqlalchemy.exc import IntegrityError

from app.models import Appointment, AppointmentReview
from test_appointments_api import add_appointment, session_factory, world


def create_completed_appointment(session_factory, world):
    return add_appointment(
        session_factory,
        world["ayse_10"],
        world["mehmet"],
        world["mat"],
        "completed",
    )


def test_review_is_linked_to_appointment_and_its_participants(
    session_factory, world
):
    appointment_id = create_completed_appointment(session_factory, world)

    db = session_factory()
    try:
        review = AppointmentReview(
            appointment_id=appointment_id,
            rating=5,
            comment="  Çok iyi bir mentör.  ",
        )
        db.add(review)
        db.commit()

        saved = db.get(Appointment, appointment_id)

        assert saved.review.rating == 5
        assert type(saved.review.rating) is int
        assert saved.review.comment == "Çok iyi bir mentör."
        assert saved.review.appointment.mentee.id == world["mehmet"]
        assert saved.review.appointment.slot.mentor_user_id == world["ayse"]
    finally:
        db.close()


@pytest.mark.parametrize("rating", [1, 2, 3, 4, 5])
def test_valid_rating_is_accepted_as_integer(rating):
    review = AppointmentReview(rating=rating, comment=None)

    assert review.rating == rating
    assert type(review.rating) is int


def test_review_comment_can_be_optional():
    review = AppointmentReview(rating=5, comment=None)

    assert review.comment is None


def test_review_comment_is_trimmed():
    review = AppointmentReview(
        rating=4,
        comment="  Faydalı bir görüşmeydi.  ",
    )

    assert review.comment == "Faydalı bir görüşmeydi."


@pytest.mark.parametrize("rating", [0, 6, 3.5, True, "5"])
def test_invalid_rating_is_rejected(rating):
    with pytest.raises(ValueError):
        AppointmentReview(rating=rating)


@pytest.mark.parametrize(
    "comment",
    [
        "",
        "   ",
        "  \t\n  ",
        "\t\n",
        "\r\n\t",
        "\u00a0",
        "\x1c",
        "\x1d",
        "\x1e",
        "\x1f",
        "\u0085",
        "x" * 1001,
        123,
    ],
)
def test_invalid_comment_is_rejected(comment):
    with pytest.raises(ValueError):
        AppointmentReview(rating=5, comment=comment)


def test_review_comment_can_be_persisted_as_null(session_factory, world):
    appointment_id = create_completed_appointment(session_factory, world)

    db = session_factory()
    try:
        db.add(AppointmentReview(
            appointment_id=appointment_id,
            rating=5,
            comment=None,
        ))
        db.commit()

        saved = db.query(AppointmentReview).filter_by(
            appointment_id=appointment_id
        ).one()

        assert saved.comment is None
    finally:
        db.close()


def test_review_accepts_exactly_1000_characters_in_sqlite(session_factory, world):
    appointment_id = create_completed_appointment(session_factory, world)

    db = session_factory()
    try:
        comment = "x" * 1000
        db.add(AppointmentReview(
            appointment_id=appointment_id,
            rating=5,
            comment=comment,
        ))
        db.commit()

        saved = db.query(AppointmentReview).filter_by(
            appointment_id=appointment_id
        ).one()

        assert len(saved.comment) == 1000
    finally:
        db.close()


def test_only_one_review_can_exist_for_an_appointment(
    session_factory, world
):
    appointment_id = create_completed_appointment(session_factory, world)

    db = session_factory()
    try:
        db.add(
            AppointmentReview(
                appointment_id=appointment_id,
                rating=5,
            )
        )
        db.commit()

        db.add(
            AppointmentReview(
                appointment_id=appointment_id,
                rating=4,
            )
        )

        with pytest.raises(IntegrityError):
            db.commit()

        db.rollback()
    finally:
        db.close()


@pytest.mark.parametrize("rating", [1, 2, 3, 4, 5])
def test_database_accepts_valid_rating_values(session_factory, world, rating):
    appointment_id = create_completed_appointment(session_factory, world)

    db = session_factory()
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


@pytest.mark.parametrize(
    ("rating", "comment"),
    [
        (0, None),
        (6, None),
        (3.5, None),
        (5, ""),
        (5, "   "),
        (5, "\t\n"),
        (5, "\r\n\t"),
        (5, "\u00a0"),
        (5, " padded "),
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
def test_database_constraints_reject_invalid_values(
    session_factory, world, rating, comment
):
    appointment_id = create_completed_appointment(session_factory, world)

    db = session_factory()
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


def test_review_foreign_key_restricts_appointment_deletion_in_metadata():
    foreign_key = next(
        fk
        for fk in AppointmentReview.__table__.foreign_keys
        if fk.parent.name == "appointment_id"
    )

    assert foreign_key.ondelete == "RESTRICT"
    assert foreign_key.column.table.name == "appointments"
