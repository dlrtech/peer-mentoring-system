from sqlalchemy import Column, Integer, String, ForeignKey, UniqueConstraint, CheckConstraint
from sqlalchemy.orm import relationship

from app.database import Base


class MentorCourse(Base):
    __tablename__ = "mentor_courses"

    __table_args__ = (
        UniqueConstraint(
            "mentor_id",
            "course_id",
            name="uq_mentor_course"
        ),
        CheckConstraint(
            "letter_grade IS NULL OR letter_grade IN ('AA','BA','BB','CB','CC')",
            name="ck_mentor_course_letter_grade"
        ),
    )

    id = Column(Integer, primary_key=True, index=True)

    mentor_id = Column(
        Integer,
        ForeignKey("mentor_profiles.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    course_id = Column(
        Integer,
        ForeignKey("courses.id", ondelete="CASCADE"),
        nullable=False,
        index=True
    )

    letter_grade = Column(String(2), nullable=True)

    mentor = relationship(
        "MentorProfile",
        back_populates="mentor_courses"
    )

    course = relationship(
        "Course",
        back_populates="mentor_courses"
    )