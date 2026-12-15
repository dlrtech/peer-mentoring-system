from sqlalchemy import (
    CheckConstraint,
    Column,
    DateTime,
    ForeignKey,
    Integer,
    Text,
    UniqueConstraint,
    func,
)
from sqlalchemy.orm import relationship, validates

from app.database import Base


class AppointmentReview(Base):
    __tablename__ = "appointment_reviews"

    __table_args__ = (
        CheckConstraint(
            "rating IN (1, 2, 3, 4, 5)",
            name="ck_appointment_reviews_rating",
        ),
        CheckConstraint(
            "comment IS NULL OR ("
            "length(comment) <= 1000 "
            "AND length(trim(comment, char(9, 10, 11, 12, 13, 28, 29, 30, 31, 32, 133, 160, 5760, 8192, 8193, 8194, 8195, 8196, 8197, 8198, 8199, 8200, 8201, 8202, 8232, 8233, 8239, 8287, 12288))) > 0 "
            "AND comment = trim(comment, char(9, 10, 11, 12, 13, 28, 29, 30, 31, 32, 133, 160, 5760, 8192, 8193, 8194, 8195, 8196, 8197, 8198, 8199, 8200, 8201, 8202, 8232, 8233, 8239, 8287, 12288))"
            ")",
            name="ck_appointment_reviews_comment_sqlite",
        ).ddl_if(dialect="sqlite"),
        CheckConstraint(
            "comment IS NULL OR ("
            "char_length(comment) <= 1000 "
            "AND btrim(comment, chr(9) || chr(10) || chr(11) || chr(12) || chr(13) || chr(28) || chr(29) || chr(30) || chr(31) || chr(32) || chr(133) || chr(160) || chr(5760) || chr(8192) || chr(8193) || chr(8194) || chr(8195) || chr(8196) || chr(8197) || chr(8198) || chr(8199) || chr(8200) || chr(8201) || chr(8202) || chr(8232) || chr(8233) || chr(8239) || chr(8287) || chr(12288)) <> '' "
            "AND comment = btrim(comment, chr(9) || chr(10) || chr(11) || chr(12) || chr(13) || chr(28) || chr(29) || chr(30) || chr(31) || chr(32) || chr(133) || chr(160) || chr(5760) || chr(8192) || chr(8193) || chr(8194) || chr(8195) || chr(8196) || chr(8197) || chr(8198) || chr(8199) || chr(8200) || chr(8201) || chr(8202) || chr(8232) || chr(8233) || chr(8239) || chr(8287) || chr(12288))"
            ")",
            name="ck_appointment_reviews_comment_postgresql",
        ).ddl_if(dialect="postgresql"),
        UniqueConstraint(
            "appointment_id",
            name="uq_appointment_reviews_appointment",
        ),
    )

    id = Column(Integer, primary_key=True, index=True)

    appointment_id = Column(
        Integer,
        ForeignKey("appointments.id", ondelete="RESTRICT"),
        nullable=False,
    )

    rating = Column(Integer, nullable=False)

    comment = Column(Text, nullable=True)

    created_at = Column(
        DateTime(timezone=True),
        server_default=func.now(),
        nullable=False,
    )

    appointment = relationship(
        "Appointment",
        back_populates="review",
    )

    @validates("rating")
    def validate_rating(self, key, value):
        if type(value) is not int or value not in (1, 2, 3, 4, 5):
            raise ValueError("Puan 1 ile 5 arasında tam sayı olmalıdır.")
        return value

    @validates("comment")
    def normalize_comment(self, key, value):
        if value is None:
            return None

        if not isinstance(value, str):
            raise ValueError("Yorum metin olmalıdır.")

        value = value.strip()

        if not value:
            raise ValueError("Yorum boş olamaz.")

        if len(value) > 1000:
            raise ValueError("Yorum en fazla 1000 karakter olabilir.")

        return value
