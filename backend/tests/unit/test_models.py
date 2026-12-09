
from sqlalchemy import CheckConstraint, Index, UniqueConstraint
from sqlalchemy.dialects.postgresql import ExcludeConstraint
from sqlalchemy.orm import configure_mappers

from app.database import Base
from app.models import (
    User,
    MentorProfile,
    Course,
    MentorCourse,
    MentorAvailabilitySlot,
    Appointment,
    AppointmentMessage,
    Notification,
)


def test_required_models():
    expected_tables = {
        "users",
        "mentor_profiles",
        "courses",
        "mentor_courses",
        "mentor_availability_slots",
        "appointments",
        "appointment_messages",
        "notifications",
    }

    assert expected_tables.issubset(
        Base.metadata.tables.keys()
    )


def test_model_relationships():
    configure_mappers()

    assert User.mentor_profile.property.uselist is False
    assert User.availability_slots.property.uselist is True
    assert MentorProfile.mentor_courses.property.uselist is True
    assert Course.mentor_courses.property.uselist is True


def test_unique_user_email():
    assert User.__table__.c.email.unique is True


def test_unique_mentor_profile():
    assert MentorProfile.__table__.c.user_id.unique is True


def test_unique_course_code():
    assert Course.__table__.c.code.unique is True


def test_course_name_not_unique():
    assert not Course.__table__.c.name.unique


def test_unique_mentor_course():
    constraints = MentorCourse.__table__.constraints

    assert any(
        isinstance(constraint, UniqueConstraint)
        and set(constraint.columns.keys()) == {
            "mentor_id", "course_id"
        }
        for constraint in constraints
    )


def test_availability_slot_required_fields():
    table = MentorAvailabilitySlot.__table__

    assert table.c.mentor_user_id.nullable is False
    assert table.c.starts_at.nullable is False
    assert table.c.ends_at.nullable is False
    assert table.c.is_active.nullable is False
    assert table.c.created_at.nullable is False
    assert table.c.updated_at.nullable is False

    assert table.c.starts_at.type.timezone is True
    assert table.c.ends_at.type.timezone is True


def test_availability_slot_check_constraint():
    constraints = MentorAvailabilitySlot.__table__.constraints

    assert any(
        isinstance(constraint, CheckConstraint)
        and constraint.name == "ck_mentor_availability_slot_valid_range"
        for constraint in constraints
    )


def test_availability_slot_index():
    indexes = MentorAvailabilitySlot.__table__.indexes

    assert any(
        isinstance(index, Index)
        and index.name == "ix_mentor_availability_slots_mentor_starts_at"
        for index in indexes
    )


def test_availability_slot_postgresql_exclusion_constraint():
    constraints = MentorAvailabilitySlot.__table__.constraints

    assert any(
        isinstance(constraint, ExcludeConstraint)
        and constraint.name == "ex_mentor_availability_slot_no_overlap"
        for constraint in constraints
    )


def test_appointment_relationships():
    configure_mappers()

    assert Appointment.slot.property.uselist is False
    assert Appointment.mentee.property.uselist is False
    assert Appointment.course.property.uselist is False
    assert Appointment.cancelled_by.property.uselist is False
    assert Appointment.completed_by.property.uselist is False


def test_appointment_required_fields():
    table = Appointment.__table__

    required_fields = [
        "slot_id",
        "mentee_user_id",
        "course_id",
        "status",
        "created_at",
        "updated_at",
    ]

    for field in required_fields:
        assert table.c[field].nullable is False


def test_appointment_status_check_constraint():
    constraints = Appointment.__table__.constraints

    assert any(
        isinstance(constraint, CheckConstraint)
        and constraint.name == "ck_appointment_status"
        for constraint in constraints
    )


def test_appointment_active_slot_unique_index():
    indexes = Appointment.__table__.indexes

    index = next(
        (
            index
            for index in indexes
            if index.name == "uq_appointments_slot_active"
        ),
        None,
    )

    assert index is not None
    assert index.unique is True

    postgresql_where = str(
        index.dialect_options["postgresql"].get("where")
    )

    assert "pending" in postgresql_where
    assert "approved" in postgresql_where
    assert "completed" in postgresql_where


def test_appointment_foreign_keys():
    table = Appointment.__table__

    expected_foreign_keys = {
        "slot_id": "mentor_availability_slots.id",
        "mentee_user_id": "users.id",
        "course_id": "courses.id",
        "cancelled_by_user_id": "users.id",
        "completed_by_user_id": "users.id",
    }

    for column_name, target in expected_foreign_keys.items():
        foreign_key = next(iter(table.c[column_name].foreign_keys))
        assert str(foreign_key.target_fullname) == target


def test_appointment_message_relationships():
    configure_mappers()

    assert AppointmentMessage.appointment.property.uselist is False
    assert AppointmentMessage.sender.property.uselist is False
    assert Appointment.messages.property.uselist is True


def test_appointment_message_required_fields():
    table = AppointmentMessage.__table__

    required_fields = [
        "appointment_id",
        "sender_user_id",
        "body",
        "created_at",
    ]

    for field in required_fields:
        assert table.c[field].nullable is False

    assert table.c.read_at.nullable is True


def test_appointment_message_body_check_constraint():
    constraints = AppointmentMessage.__table__.constraints

    assert any(
        isinstance(constraint, CheckConstraint)
        and constraint.name == "ck_appointment_message_body_not_empty"
        for constraint in constraints
    )


def test_appointment_message_foreign_keys():
    table = AppointmentMessage.__table__

    expected_foreign_keys = {
        "appointment_id": "appointments.id",
        "sender_user_id": "users.id",
    }

    for column_name, target in expected_foreign_keys.items():
        foreign_key = next(iter(table.c[column_name].foreign_keys))
        assert str(foreign_key.target_fullname) == target


def test_appointment_message_index():
    indexes = AppointmentMessage.__table__.indexes

    assert any(
        isinstance(index, Index)
        and index.name == "ix_appointment_messages_appointment_created"
        for index in indexes
    )

def test_notification_relationships():
    configure_mappers()

    assert Notification.recipient.property.uselist is False
    assert Notification.actor.property.uselist is False
    assert Notification.appointment.property.uselist is False

    assert User.received_notifications.property.uselist is True
    assert User.sent_notifications.property.uselist is True
    assert Appointment.notifications.property.uselist is True


def test_notification_required_fields():
    table = Notification.__table__

    required_fields = [
        "recipient_user_id",
        "notification_type",
        "message",
        "created_at",
    ]

    for field in required_fields:
        assert table.c[field].nullable is False

    assert table.c.actor_user_id.nullable is True
    assert table.c.appointment_id.nullable is True
    assert table.c.read_at.nullable is True


def test_notification_type_check_constraint():
    constraints = Notification.__table__.constraints

    assert any(
        isinstance(constraint, CheckConstraint)
        and constraint.name == "ck_notification_type"
        for constraint in constraints
    )


def test_notification_foreign_keys():
    table = Notification.__table__

    expected_foreign_keys = {
        "recipient_user_id": ("users.id", "RESTRICT"),
        "actor_user_id": ("users.id", "SET NULL"),
        "appointment_id": ("appointments.id", "SET NULL"),
    }

    for column_name, (target, ondelete) in expected_foreign_keys.items():
        foreign_key = next(iter(table.c[column_name].foreign_keys))

        assert str(foreign_key.target_fullname) == target
        assert foreign_key.ondelete == ondelete


def test_notification_indexes():
    indexes = Notification.__table__.indexes

    index_names = {index.name for index in indexes}

    assert "ix_notifications_recipient_created" in index_names
    assert "ix_notifications_unread" in index_names
