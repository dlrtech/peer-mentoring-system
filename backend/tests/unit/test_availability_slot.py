from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.models  # Model iliskilerinin kayit edilmesi icin
from app.database import Base
from app.models import Course, User
from app.models.appointment import Appointment
from app.models.mentor import MentorProfile
from app.models.mentor_availability_slot import MentorAvailabilitySlot
from app.schemas.availability_slot import (
    AvailabilitySlotCreate,
    AvailabilitySlotUpdate,
)
from app.services.availability_slot import (
    create_slot,
    deactivate_slot,
    list_slots,
    update_slot,
)

from unittest.mock import Mock

from sqlalchemy.exc import IntegrityError


@pytest.fixture
def session_factory():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)

    yield factory

    engine.dispose()


@pytest.fixture
def db(session_factory):
    session = session_factory()
    try:
        yield session
    finally:
        session.close()


def make_user(db, name, email):
    user = User(
        full_name=name,
        email=email,
        password_hash="hashed-password",
        is_verified=True,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    return user


@pytest.fixture
def mentor_id(db):
    user = make_user(db, "Test Mentor", "mentor@test.edu.tr")
    profile = MentorProfile(
        user_id=user.id,
        bio="Test mentor profile",
        department="Computer Engineering",
    )
    db.add(profile)
    db.commit()
    return user.id


@pytest.fixture
def second_mentor_id(db):
    user = make_user(db, "Second Mentor", "mentor2@test.edu.tr")
    profile = MentorProfile(
        user_id=user.id,
        bio="Second mentor profile",
        department="Computer Engineering",
    )
    db.add(profile)
    db.commit()
    return user.id


@pytest.fixture
def mentee_id(db):
    user = make_user(db, "Test Mentee", "mentee@test.edu.tr")
    return user.id


@pytest.fixture
def course_id(db):
    course = Course(
        code="BYM308",
        name="Artificial Intelligence",
        description=None,
    )
    db.add(course)
    db.commit()
    db.refresh(course)
    return course.id


def future_start(hours=48):
    return datetime.now(timezone.utc) + timedelta(hours=hours)


def slot_data(starts_at=None, ends_at=None):
    starts_at = starts_at or future_start()
    ends_at = ends_at or starts_at + timedelta(hours=1)

    return AvailabilitySlotCreate(
        starts_at=starts_at,
        ends_at=ends_at,
    )


def test_create_slot_success(db, mentor_id):
    starts_at = future_start()

    slot = create_slot(
        db,
        mentor_id,
        slot_data(starts_at, starts_at + timedelta(hours=1)),
    )

    assert slot.id is not None
    assert slot.mentor_user_id == mentor_id
    assert slot.is_active is True


def test_create_slot_in_past_returns_422(db, mentor_id):
    starts_at = datetime.now(timezone.utc) - timedelta(hours=2)

    with pytest.raises(HTTPException) as exc:
        create_slot(
            db,
            mentor_id,
            slot_data(starts_at, starts_at + timedelta(hours=1)),
        )

    assert exc.value.status_code == 422


def test_create_overlapping_slot_returns_409(db, mentor_id):
    starts_at = future_start()

    create_slot(
        db,
        mentor_id,
        slot_data(starts_at, starts_at + timedelta(hours=2)),
    )

    with pytest.raises(HTTPException) as exc:
        create_slot(
            db,
            mentor_id,
            slot_data(
                starts_at + timedelta(hours=1),
                starts_at + timedelta(hours=3),
            ),
        )

    assert exc.value.status_code == 409


def test_list_slots_can_include_inactive(db, mentor_id):
    slot = create_slot(db, mentor_id, slot_data())
    deactivate_slot(db, mentor_id, slot.id)

    active_slots = list_slots(db, mentor_id)
    all_slots = list_slots(db, mentor_id, include_inactive=True)

    assert active_slots == []
    assert len(all_slots) == 1
    assert all_slots[0].is_active is False


def test_update_slot_success(db, mentor_id):
    slot = create_slot(db, mentor_id, slot_data())
    new_start = future_start(hours=96)
    new_end = new_start + timedelta(hours=1)

    updated = update_slot(
        db,
        mentor_id,
        slot.id,
        AvailabilitySlotUpdate(
            starts_at=new_start,
            ends_at=new_end,
        ),
    )

    assert updated.id == slot.id
    assert updated.starts_at.replace(tzinfo=timezone.utc) == new_start
    assert updated.ends_at.replace(tzinfo=timezone.utc) == new_end


def test_slot_with_appointment_history_cannot_change_time(
    db, mentor_id, mentee_id, course_id
):
    slot = create_slot(db, mentor_id, slot_data())

    appointment = Appointment(
        slot_id=slot.id,
        mentee_user_id=mentee_id,
        course_id=course_id,
        status="rejected",
    )
    db.add(appointment)
    db.commit()

    with pytest.raises(HTTPException) as exc:
        update_slot(
            db,
            mentor_id,
            slot.id,
            AvailabilitySlotUpdate(
                starts_at=future_start(hours=48) + timedelta(minutes=15)
            ),
        )

    assert exc.value.status_code == 409


def test_slot_with_active_appointment_cannot_be_deactivated(
    db, mentor_id, mentee_id, course_id
):
    slot = create_slot(db, mentor_id, slot_data())

    appointment = Appointment(
        slot_id=slot.id,
        mentee_user_id=mentee_id,
        course_id=course_id,
        status="approved",
    )
    db.add(appointment)
    db.commit()

    with pytest.raises(HTTPException) as exc:
        deactivate_slot(db, mentor_id, slot.id)

    assert exc.value.status_code == 409


def test_cannot_access_another_mentors_slot(
    db, mentor_id, second_mentor_id
):
    slot = create_slot(db, mentor_id, slot_data())

    with pytest.raises(HTTPException) as exc:
        update_slot(
            db,
            second_mentor_id,
            slot.id,
            AvailabilitySlotUpdate(
                starts_at=future_start(hours=48) + timedelta(minutes=15)
            ),
        )

    assert exc.value.status_code == 404

def test_cannot_deactivate_another_mentors_slot(
    db, mentor_id, second_mentor_id
):
    slot = create_slot(db, mentor_id, slot_data())

    with pytest.raises(HTTPException) as exc:
        deactivate_slot(
            db,
            second_mentor_id,
            slot.id,
        )

    assert exc.value.status_code == 404


def test_user_without_mentor_profile_cannot_create_slot(db):
    user = make_user(db, "Regular User", "regular@test.edu.tr")

    with pytest.raises(HTTPException) as exc:
        create_slot(db, user.id, slot_data())

    assert exc.value.status_code == 404

@pytest.mark.parametrize("end_offset", [-1, 0])
def test_create_slot_with_invalid_time_range_raises_validation_error(
    end_offset,
):
    starts_at = future_start()
    ends_at = starts_at + timedelta(hours=end_offset)

    with pytest.raises(ValueError):
        AvailabilitySlotCreate(
            starts_at=starts_at,
            ends_at=ends_at,
        )

@pytest.mark.parametrize("naive_field", ["starts_at", "ends_at"])
def test_create_slot_rejects_naive_datetime(naive_field):
    starts_at = future_start()
    ends_at = starts_at + timedelta(hours=1)

    payload = {
        "starts_at": starts_at,
        "ends_at": ends_at,
    }
    payload[naive_field] = payload[naive_field].replace(tzinfo=None)

    with pytest.raises(ValueError):
        AvailabilitySlotCreate(**payload)


def test_update_slot_with_empty_payload_raises_validation_error():
    with pytest.raises(ValueError):
        AvailabilitySlotUpdate()


@pytest.mark.parametrize(
    "payload",
    [
        {"starts_at": None},
        {"ends_at": None},
    ],
)
def test_update_slot_with_null_field_raises_validation_error(payload):
    with pytest.raises(ValueError):
        AvailabilitySlotUpdate(**payload)

def test_update_slot_with_invalid_time_range_returns_422(db, mentor_id):
    slot = create_slot(db, mentor_id, slot_data())

    with pytest.raises(HTTPException) as exc:
        update_slot(
            db,
            mentor_id,
            slot.id,
            AvailabilitySlotUpdate(
                ends_at=slot.starts_at.replace(tzinfo=timezone.utc)
            ),
        )

    assert exc.value.status_code == 422


def test_update_slot_with_unchanged_time_returns_existing_slot(db, mentor_id):
    slot = create_slot(db, mentor_id, slot_data())

    original_start = slot.starts_at.replace(tzinfo=timezone.utc)

    updated = update_slot(
        db,
        mentor_id,
        slot.id,
        AvailabilitySlotUpdate(starts_at=original_start),
    )

    assert updated.id == slot.id
    assert updated.starts_at.replace(tzinfo=timezone.utc) == original_start

def test_create_slot_integrity_error_rolls_back(db, mentor_id, monkeypatch):
    rollback_mock = Mock()

    monkeypatch.setattr(
        db,
        "commit",
        Mock(side_effect=IntegrityError("forced", {}, Exception("test"))),
    )
    monkeypatch.setattr(db, "rollback", rollback_mock)

    with pytest.raises(HTTPException) as exc:
        create_slot(db, mentor_id, slot_data())

    assert exc.value.status_code == 409
    rollback_mock.assert_called_once()


def test_update_slot_integrity_error_rolls_back(
    db, mentor_id, monkeypatch
):
    slot = create_slot(db, mentor_id, slot_data())
    rollback_mock = Mock()

    monkeypatch.setattr(
        db,
        "commit",
        Mock(side_effect=IntegrityError("forced", {}, Exception("test"))),
    )
    monkeypatch.setattr(db, "rollback", rollback_mock)

    new_start = future_start(hours=96)
    new_end = new_start + timedelta(hours=1)

    with pytest.raises(HTTPException) as exc:
        update_slot(
            db,
            mentor_id,
            slot.id,
            AvailabilitySlotUpdate(
                starts_at=new_start,
                ends_at=new_end,
            ),
        )

    assert exc.value.status_code == 409
    rollback_mock.assert_called_once()


def test_deactivate_slot_integrity_error_rolls_back(
    db, mentor_id, monkeypatch
):
    slot = create_slot(db, mentor_id, slot_data())
    rollback_mock = Mock()

    monkeypatch.setattr(
        db,
        "commit",
        Mock(side_effect=IntegrityError("forced", {}, Exception("test"))),
    )
    monkeypatch.setattr(db, "rollback", rollback_mock)

    with pytest.raises(HTTPException) as exc:
        deactivate_slot(db, mentor_id, slot.id)

    assert exc.value.status_code == 409
    rollback_mock.assert_called_once()