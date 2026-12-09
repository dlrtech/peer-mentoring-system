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


class Notification(Base):
    __tablename__ = "notifications"

    __table_args__ = (
        CheckConstraint(
            "notification_type IN ("
            "'appointment_requested', "
            "'appointment_approved', "
            "'appointment_rejected', "
            "'appointment_cancelled', "
            "'appointment_completed', "
            "'new_message'"
            ")",
            name="ck_notification_type",
        ),
        Index(
            "ix_notifications_recipient_created",
            "recipient_user_id",
            text("created_at DESC"),
            text("id DESC"),
        ),
        Index(
            "ix_notifications_unread",
            "recipient_user_id",
            postgresql_where=text("read_at IS NULL"),
            sqlite_where=text("read_at IS NULL"),
        ),
    )

    id = Column(Integer, primary_key=True)

    recipient_user_id = Column(
    Integer,
    ForeignKey("users.id", ondelete="RESTRICT"),
    nullable=False,
    )

    actor_user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="SET NULL"),
        nullable=True,
    )

    appointment_id = Column(
        Integer,
        ForeignKey("appointments.id", ondelete="SET NULL"),
        nullable=True,
        index=True,
    )

    notification_type = Column(
        String(40),
        nullable=False,
    )

    message = Column(Text, nullable=False)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    read_at = Column(
        DateTime(timezone=True),
        nullable=True,
    )

    recipient = relationship(
        "User",
        foreign_keys=[recipient_user_id],
        back_populates="received_notifications",
    )

    actor = relationship(
        "User",
        foreign_keys=[actor_user_id],
        back_populates="sent_notifications",
    )

    appointment = relationship(
        "Appointment",
        back_populates="notifications",
    )