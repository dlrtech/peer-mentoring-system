
from sqlalchemy import (
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    String,
    Text,
    func,
    text,
)
from sqlalchemy.orm import relationship

from app.database import Base


class Appointment(Base):
    __tablename__ = "appointments"

    __table_args__ = (
        CheckConstraint(
            "status IN ('pending', 'approved', 'rejected', 'cancelled', 'completed')",
            name="ck_appointment_status",
        ),
        Index(
            "uq_appointments_slot_active",
            "slot_id",
            unique=True,
            postgresql_where=text(
                "status IN ('pending', 'approved', 'completed')"
            ),
            sqlite_where=text(
                "status IN ('pending', 'approved', 'completed')"
            ),
        ),
    )

    id = Column(Integer, primary_key=True, index=True)

    slot_id = Column(
        Integer,
        ForeignKey("mentor_availability_slots.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )

    mentee_user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )

    course_id = Column(
        Integer,
        ForeignKey("courses.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )

    status = Column(
        String(20),
        nullable=False,
        default="pending",
        server_default=text("'pending'"),
    )

    request_note = Column(Text, nullable=True)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    updated_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        onupdate=func.now(),
        nullable=False,
    )

    responded_at = Column(
        DateTime(timezone=True),
        nullable=True,
    )

    cancelled_at = Column(
        DateTime(timezone=True),
        nullable=True,
    )

    cancelled_by_user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=True,
    )

    completed_at = Column(
        DateTime(timezone=True),
        nullable=True,
    )

    completed_by_user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=True,
    )

    slot = relationship("MentorAvailabilitySlot")
    mentee = relationship("User", foreign_keys=[mentee_user_id])
    course = relationship("Course")

    cancelled_by = relationship(
        "User",
        foreign_keys=[cancelled_by_user_id],
    )

    completed_by = relationship(
        "User",
        foreign_keys=[completed_by_user_id],
    )

    messages = relationship(
        "AppointmentMessage",
        back_populates="appointment",
        passive_deletes="all",
    )

    notifications = relationship(
        "Notification",
        back_populates="appointment",
        passive_deletes="all",
    )

    review = relationship(
        "AppointmentReview",
        back_populates="appointment",
        uselist=False,
        passive_deletes="all",
    )
