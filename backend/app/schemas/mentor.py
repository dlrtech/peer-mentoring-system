from pydantic import BaseModel, ConfigDict, Field, model_validator

from app.schemas.course import CourseSummary


class MentorProfileCreate(BaseModel):
    model_config = ConfigDict(
        str_strip_whitespace=True,
        extra="forbid"
    )

    bio: str = Field(min_length=1, max_length=500)
    department: str = Field(min_length=2, max_length=100)


class MentorProfileUpdate(BaseModel):
    model_config = ConfigDict(
        str_strip_whitespace=True,
        extra="forbid"
    )

    bio: str | None = Field(default=None, min_length=1, max_length=500)
    department: str | None = Field(default=None, min_length=2, max_length=100)

    @model_validator(mode="after")
    def at_least_one_field(self) -> "MentorProfileUpdate":
        if self.bio is None and self.department is None:
            raise ValueError("En az bir alan göndermelisiniz.")
        return self


class MentorProfileResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    user_id: int
    bio: str
    department: str
    courses: list[CourseSummary] = Field(default_factory=list)


class MentorCourseCreate(BaseModel):
    model_config = ConfigDict(extra="forbid")

    course_id: int = Field(gt=0, strict=True)


class MentorCourseResponse(BaseModel):
    model_config = ConfigDict(from_attributes=True)

    id: int
    mentor_id: int
    course_id: int