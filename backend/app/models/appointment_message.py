
from sqlalchemy import (
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    Text,
    func,
)
from sqlalchemy.orm import relationship

from app.database import Base


class AppointmentMessage(Base):
    __tablename__ = "appointment_messages"

    __table_args__ = (
        CheckConstraint(
            "length(trim(body)) > 0",
            name="ck_appointment_message_body_not_empty",
        ),
        Index(
            "ix_appointment_messages_appointment_created",
            "appointment_id",
            "created_at",
        ),
    )

    id = Column(Integer, primary_key=True, index=True)

    appointment_id = Column(
        Integer,
        ForeignKey("appointments.id", ondelete="RESTRICT"),
        nullable=False,
    )

    sender_user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
        index=True,
    )

    body = Column(Text, nullable=False)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    read_at = Column(
        DateTime(timezone=True),
        nullable=True,
    )

    appointment = relationship(
        "Appointment",
        back_populates="messages",
    )

    sender = relationship("User")
