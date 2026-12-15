"""Mentör aramasında puan (Faz 5). Sorumlu: Yusuf.

Kurallar (Dilara'nın Faz 5 gereksinimleri §2-3, grupta anlaşıldı):
- Her sonuçta average_rating (ham ortalama, yuvarlama ekranda) ve review_count.
- Değerlendirmesi olmayan mentör: average_rating null, review_count 0; filtre yoksa listelenir.
- min_rating (1-5, ondalık olabilir) gerçek ortalamaya uygulanır; değerlendirmesiz mentör elenir.
- Diğer filtrelerle (ders, saat) birlikte çalışır.
"""

from datetime import datetime, timedelta, timezone

import pytest

from app.models import Appointment, AppointmentReview, Course, MentorCourse, MentorProfile, User
from app.security.token import create_access_token
from test_search_api import (  # noqa: F401  (pytest fixture'ları)
    TOMORROW_10,
    add_slot,
    client,
    data,
    session_factory,
    token_settings,
    window,
)

PAST = datetime.now(timezone.utc) - timedelta(days=3)


def add_mentor(session_factory, name, course_code="MAT101"):
    """Matematik veren ikinci bir doğrulanmış mentör: (kullanıcı, profil)."""
    db = session_factory()
    user = User(full_name=name, email=f"{name.lower()}@example.com", password_hash="x", is_verified=True)
    db.add(user)
    db.flush()
    profile = MentorProfile(user_id=user.id, bio="Yardımcı olurum.", department="Bilgisayar Mühendisliği")
    db.add(profile)
    db.flush()
    course_id = db.query(Course.id).filter(Course.code == course_code).scalar()
    db.add(MentorCourse(mentor_id=profile.id, course_id=course_id))
    db.commit()
    ids = (user.id, profile.id)
    db.close()
    return ids


def add_reviews(session_factory, mentor_user_id, mentee_id, ratings):
    """Her puan için geçmiş bir slotta tamamlanmış randevu ve değerlendirmesi."""
    for index, rating in enumerate(ratings):
        slot_id = add_slot(session_factory, mentor_user_id, PAST - timedelta(hours=2 * index))
        db = session_factory()
        appointment = Appointment(slot_id=slot_id, mentee_user_id=mentee_id, course_id=1, status="completed")
        db.add(appointment)
        db.flush()
        db.add(AppointmentReview(appointment_id=appointment.id, rating=rating))
        db.commit()
        db.close()


def search(client, user_id, **params):
    response = client.get(
        "/mentors/search",
        params={"course_name": "matematik", **params},
        headers={"Authorization": f"Bearer {create_access_token(user_id)}"},
    )
    assert response.status_code == 200, response.text
    return response.json()


def by_name(results):
    return {item["full_name"]: (item["average_rating"], item["review_count"]) for item in results}


def test_results_include_raw_average_and_count(client, session_factory, data):
    add_reviews(session_factory, data["ayse"], data["mehmet"], [5, 4, 4])  # 4.333...

    (result,) = search(client, data["mehmet"])

    assert result["review_count"] == 3
    assert result["average_rating"] == pytest.approx(13 / 3)  # ham değer, yuvarlanmaz


def test_mentor_without_reviews_is_listed_with_null_average(client, session_factory, data):
    add_mentor(session_factory, "Zeynep")
    add_reviews(session_factory, data["ayse"], data["mehmet"], [4])

    assert by_name(search(client, data["mehmet"])) == {"Ayşe Test": (4.0, 1), "Zeynep": (None, 0)}


def test_average_is_per_mentor(client, session_factory, data):
    zeynep, _ = add_mentor(session_factory, "Zeynep")
    add_reviews(session_factory, data["ayse"], data["mehmet"], [5, 3])
    add_reviews(session_factory, zeynep, data["mehmet"], [2])

    assert by_name(search(client, data["mehmet"])) == {"Ayşe Test": (4.0, 2), "Zeynep": (2.0, 1)}


def test_min_rating_uses_raw_average_and_drops_unrated(client, session_factory, data):
    zeynep, _ = add_mentor(session_factory, "Zeynep")
    add_mentor(session_factory, "Puansiz")
    add_reviews(session_factory, data["ayse"], data["mehmet"], [5, 4, 4])  # 4.33: ekranda "4,3"
    add_reviews(session_factory, zeynep, data["mehmet"], [4, 5])           # 4.5

    assert set(by_name(search(client, data["mehmet"], min_rating=4))) == {"Ayşe Test", "Zeynep"}
    # 4.33, 4.35 eşiğini geçmez (ekranda 4,3); yuvarlanmış değerle değil ham değerle karşılaştırılır.
    assert set(by_name(search(client, data["mehmet"], min_rating=4.35))) == {"Zeynep"}
    assert set(by_name(search(client, data["mehmet"], min_rating=4.5))) == {"Zeynep"}  # sınır dahil
    assert search(client, data["mehmet"], min_rating=4.6) == []
    # Filtre yokken puansız mentör de listelenir.
    assert "Puansiz" in by_name(search(client, data["mehmet"]))


def test_min_rating_combines_with_time_filter(client, session_factory, data):
    zeynep, _ = add_mentor(session_factory, "Zeynep")
    add_reviews(session_factory, data["ayse"], data["mehmet"], [5])
    add_reviews(session_factory, zeynep, data["mehmet"], [5])
    add_slot(session_factory, zeynep, TOMORROW_10)  # yalnız Zeynep'in aralıkta boş slotu var

    results = search(client, data["mehmet"], min_rating=4, **window())

    assert by_name(results) == {"Zeynep": (5.0, 1)}


def test_reviews_of_any_course_count_for_mentor(client, session_factory, data):
    """Ortalama mentörün tüm değerlendirmeleridir; aranan derse göre değişmez."""
    add_reviews(session_factory, data["ayse"], data["mehmet"], [3, 5])

    by_course = {
        name: search(client, data["mehmet"], course_name=name)[0]["average_rating"]
        for name in ("matematik", "işletim")
    }

    assert by_course == {"matematik": 4.0, "işletim": 4.0}


@pytest.mark.parametrize("value", ["0", "0.99", "5.01", "6", "-1", "dort", "nan"])
def test_invalid_min_rating_returns_422(client, data, value):
    response = client.get(
        "/mentors/search",
        params={"course_name": "matematik", "min_rating": value},
        headers={"Authorization": f"Bearer {create_access_token(data['mehmet'])}"},
    )

    assert response.status_code == 422


@pytest.mark.parametrize("value", ["1", "3.5", "5"])
def test_boundary_min_rating_is_accepted(client, data, value):
    assert search(client, data["mehmet"], min_rating=value) == []  # Ayşe'nin puanı yok
