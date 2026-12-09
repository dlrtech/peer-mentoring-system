from datetime import datetime, timedelta, timezone
from uuid import uuid4

import pytest
from sqlalchemy import func, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session

import app.models
from app.database import engine
from app.models import Course, User
from app.models.appointment import Appointment
from app.models.mentor import MentorProfile
from app.models.mentor_availability_slot import MentorAvailabilitySlot


@pytest.fixture
def db():
    connection = engine.connect()
    transaction = connection.begin()

    session = Session(
        bind=connection,
        join_transaction_mode="create_savepoint",
        expire_on_commit=False,
    )

    try:
        yield session
    finally:
        session.close()
        transaction.rollback()
        connection.close()


def create_user(db, prefix):
    user = User(
        full_name=f"Test {prefix}",
        email=f"{prefix}-{uuid4().hex}@test.edu.tr",
        password_hash="hashed-password",
        is_verified=True,
    )
    db.add(user)
    db.flush()
    return user


def create_test_records(db):
    mentor = create_user(db, "mentor")
    mentee = create_user(db, "mentee")

    profile = MentorProfile(
        user_id=mentor.id,
        bio="PostgreSQL integration test mentor",
        department="Computer Engineering",
    )
    course = Course(
        code=f"TEST-{uuid4().hex[:12]}",
        name="Integration Test Course",
        description=None,
    )

    db.add_all([profile, course])
    db.flush()

    return mentor, mentee, course


def create_slot(db, mentor_user_id, starts_at):
    slot = MentorAvailabilitySlot(
        mentor_user_id=mentor_user_id,
        starts_at=starts_at,
        ends_at=starts_at + timedelta(hours=1),
        is_active=True,
    )
    db.add(slot)
    db.commit()
    return slot


def test_postgresql_rejects_overlapping_active_slots(db):
    mentor, _, _ = create_test_records(db)

    starts_at = datetime.now(timezone.utc) + timedelta(days=3)

    create_slot(db, mentor.id, starts_at)

    overlapping_slot = MentorAvailabilitySlot(
        mentor_user_id=mentor.id,
        starts_at=starts_at + timedelta(minutes=30),
        ends_at=starts_at + timedelta(hours=1, minutes=30),
        is_active=True,
    )
    db.add(overlapping_slot)

    with pytest.raises(IntegrityError):
        db.commit()

    db.rollback()

    slot_count = db.scalar(
        select(func.count())
        .select_from(MentorAvailabilitySlot)
        .where(MentorAvailabilitySlot.mentor_user_id == mentor.id)
    )

    assert slot_count == 1


@pytest.mark.parametrize("previous_status", ["rejected", "cancelled"])
def test_postgresql_allows_slot_reuse_after_inactive_appointment_status(
    db, previous_status
):
    mentor, mentee, course = create_test_records(db)

    starts_at = datetime.now(timezone.utc) + timedelta(days=4)
    slot = create_slot(db, mentor.id, starts_at)

    previous_appointment = Appointment(
        slot_id=slot.id,
        mentee_user_id=mentee.id,
        course_id=course.id,
        status=previous_status,
    )
    db.add(previous_appointment)
    db.commit()

    new_appointment = Appointment(
        slot_id=slot.id,
        mentee_user_id=mentee.id,
        course_id=course.id,
        status="pending",
    )
    db.add(new_appointment)
    db.commit()

    appointments = db.scalars(
        select(Appointment).where(Appointment.slot_id == slot.id)
    ).all()

    assert len(appointments) == 2
    assert {appointment.status for appointment in appointments} == {
        previous_status,
        "pending",
    }


def test_postgresql_prevents_slot_reuse_after_completed_appointment(db):
    mentor, mentee, course = create_test_records(db)

    starts_at = datetime.now(timezone.utc) + timedelta(days=5)
    slot = create_slot(db, mentor.id, starts_at)

    completed_appointment = Appointment(
        slot_id=slot.id,
        mentee_user_id=mentee.id,
        course_id=course.id,
        status="completed",
    )
    db.add(completed_appointment)
    db.commit()

    new_appointment = Appointment(
        slot_id=slot.id,
        mentee_user_id=mentee.id,
        course_id=course.id,
        status="pending",
    )
    db.add(new_appointment)

    with pytest.raises(IntegrityError):
        db.commit()

    db.rollback()

    appointments = db.scalars(
        select(Appointment).where(Appointment.slot_id == slot.id)
    ).all()

    assert len(appointments) == 1
    assert appointments[0].status == "completed"
