from pydantic import BaseModel, ConfigDict


class SearchCourse(BaseModel):
    """Arama sonucunda mentorun verdiği bir ders (api-contract.md §5: id + code + name)."""

    model_config = ConfigDict(from_attributes=True)

    id: int
    code: str
    name: str


class MentorSearchResult(BaseModel):
    """GET /mentors/search yanıtındaki tek mentor. Yalnız sözleşmedeki alanlar döner."""

    mentor_id: int
    full_name: str
    department: str
    bio: str
    courses: list[SearchCourse]
    # Faz 5 (§13.1): 0,5 adımları (yarım yıldız); 3'ten az değerlendirmede None (sayı yine döner).
    average_rating: float | None = None
    review_count: int = 0
