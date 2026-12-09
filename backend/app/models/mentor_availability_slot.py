
from sqlalchemy import (
    Boolean,
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Index,
    Integer,
    func,
    text,
)
from sqlalchemy.dialects.postgresql import ExcludeConstraint
from sqlalchemy.orm import relationship

from app.database import Base


class MentorAvailabilitySlot(Base):
    __tablename__ = "mentor_availability_slots"


    __table_args__ = (
    CheckConstraint(
        "ends_at > starts_at",
        name="ck_mentor_availability_slot_valid_range",
    ),
    ExcludeConstraint(
        ("mentor_user_id", "="),
        (
            text("tstzrange(starts_at, ends_at, '[)')"),
            "&&",
        ),
        where=text("is_active = true"),
        using="gist",
        name="ex_mentor_availability_slot_no_overlap",
    ).ddl_if(dialect="postgresql"),
    Index(
        "ix_mentor_availability_slots_mentor_starts_at",
        "mentor_user_id",
        "starts_at",
    ),
)


    id = Column(Integer, primary_key=True, index=True)

    mentor_user_id = Column(
        Integer,
        ForeignKey("users.id", ondelete="RESTRICT"),
        nullable=False,
    )

    starts_at = Column(DateTime(timezone=True), nullable=False)
    ends_at = Column(DateTime(timezone=True), nullable=False)

    is_active = Column(
        Boolean,
        default=True,
        server_default=text("true"),
        nullable=False,
    )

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

    mentor = relationship(
        "User",
        back_populates="availability_slots",
    )
