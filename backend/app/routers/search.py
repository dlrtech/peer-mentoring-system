"""Mentor arama (UC-3). Sorumlu: Yusuf.

GET /mentors/search?course_name=Matematik[&available_from=...&available_to=...]
- Ders adında büyük/küçük harf duyarsız kısmi eşleşme (ILIKE).
- Giriş yapan kullanıcının kendi profili, doğrulanmamış hesaplar ve kullanıcının
  engellediği mentörler (§21) sonuçta yer almaz.
- Aynı mentor birden fazla eşleşen ders verse bile bir kez döner.
- Sonuç yoksa [] döner.
- Saat filtresi (Faz 4, §17): available_from + available_to verilirse yalnız aralıkta
  talep edilebilir slotu olan mentörler döner.
- Puan (Faz 5, §13.1): her sonuçta average_rating (0,5 adımları; 3'ten az değerlendirmede
  null) ve review_count; min_rating verilirse yalnız gösterilen ortalaması en az bu değer
  olan mentörler döner (gizlilik gerekçesi: services/rating.py).
"""

from datetime import datetime
from typing import Annotated

from fastapi import APIRouter, Depends, HTTPException, Query, status
from sqlalchemy import func, select
from sqlalchemy.orm import Session, selectinload

from app.database import get_db
from app.models.course import Course
from app.models.mentor import MentorProfile
from app.models.mentor_availability_slot import MentorAvailabilitySlot
from app.models.mentor_course import MentorCourse
from app.models.user import User
from app.schemas.search import MentorSearchResult, SearchCourse
from app.security.dependencies import get_verified_user
from app.services.appointment import free_slot_conditions, validate_time_range
from app.services.block import blocked_by_viewer
from app.services.rating import as_rating, rating_stats

router = APIRouter(prefix="/mentors", tags=["Search"])


# PostgreSQL, Türkçe olmayan locale'de "İ" harfini "i" ile eşleştiremiyor (SİSTEMLERİ -> []).
# Bu yüzden İ, I ve ı hem aramada hem ders adında "i"ye indirgenir. Bilinçli bir esneklik:
# "ısı" araması "isi" ile de eşleşir. Birleşik nokta (U+0307) da silinir.
_I_FOLD = str.maketrans("\u0130I\u0131", "iii", "\u0307")


def _fold_i(text: str) -> str:
    return text.translate(_I_FOLD)


def _fold_i_column(column):
    # translate() SQLite'ta yok; testler SQLite kullandığı için iç içe replace() kullanılır.
    return func.replace(func.replace(func.replace(column, "\u0130", "i"), "I", "i"), "\u0131", "i")


def _escape_like(text: str) -> str:
    """Kullanıcının yazdığı % ve _ karakterleri joker gibi davranmasın."""
    return text.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")


@router.get(
    "/search",
    response_model=list[MentorSearchResult],
    status_code=status.HTTP_200_OK,
)
def search_mentors(
    course_name: Annotated[str, Query(min_length=1, max_length=100)],
    available_from: datetime | None = Query(default=None),
    available_to: datetime | None = Query(default=None),
    min_rating: float | None = Query(default=None, ge=1, le=5),
    db: Session = Depends(get_db),
    current_user: User = Depends(get_verified_user),
):
    query_text = course_name.strip()
    if not query_text:
        raise HTTPException(
            status_code=422,
            detail="Ders adı boş olamaz.",
        )

    # Saat filtresi (§17): ikisi birlikte, saat dilimli ve sıralı olmalı; aksi halde 422.
    window_start, window_end = validate_time_range(available_from, available_to)

    pattern = f"%{_escape_like(_fold_i(query_text).lower())}%"

    # .any() alt sorgu (EXISTS) üretir; JOIN'den farklı olarak aynı mentoru tekrar döndürmez.
    # Puan istatistikleri mentör başına tek satırlık alt sorgudan LEFT JOIN ile gelir.
    stats = rating_stats()
    statement = (
        select(MentorProfile, stats.c.average_rating, stats.c.review_count)
        .join(MentorProfile.user)
        .outerjoin(stats, stats.c.mentor_user_id == MentorProfile.user_id)
        .where(
            User.is_verified.is_(True),
            MentorProfile.user_id != current_user.id,
            ~blocked_by_viewer(current_user.id, MentorProfile.user_id),
            MentorProfile.mentor_courses.any(
                MentorCourse.course.has(
                    _fold_i_column(Course.name).ilike(pattern, escape="\\")
                )
            ),
        )
        .options(
            selectinload(MentorProfile.user),
            selectinload(MentorProfile.mentor_courses).selectinload(MentorCourse.course),
        )
        .order_by(MentorProfile.id)
    )

    if window_start is not None:
        # Aralıkta en az bir talep edilebilir slotu olan mentörler (boş slot kuralı motorla ortak).
        statement = statement.where(
            select(MentorAvailabilitySlot.id)
            .where(
                MentorAvailabilitySlot.mentor_user_id == MentorProfile.user_id,
                *free_slot_conditions(window_start, window_end),
            )
            .exists()
        )

    if min_rating is not None:
        # Yanıttaki yuvarlanmış değere uygulanır; ortalaması NULL olan (eşik altı) mentör elenir.
        statement = statement.where(stats.c.average_rating >= min_rating)

    rows = db.execute(statement).all()

    return [
        MentorSearchResult(
            mentor_id=profile.id,
            full_name=profile.user.full_name,
            department=profile.department,
            bio=profile.bio,
            courses=[
                SearchCourse.model_validate(item.course)
                for item in sorted(profile.mentor_courses, key=lambda item: item.course.code)
            ],
            average_rating=as_rating(average),
            review_count=count or 0,
        )
        for profile, average, count in rows
    ]
