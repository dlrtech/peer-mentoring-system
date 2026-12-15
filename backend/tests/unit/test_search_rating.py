"""Mentör aramasında puan (Faz 5, §13.1). Sorumlu: Yusuf.

Kurallar (Dilara'nın Faz 5 gereksinimleri; gizlilik için Mert'in #66 incelemesi, Tuğba'nın
önerisi, Dilara onayladı):
- Her sonuçta average_rating ve review_count.
- Ortalama 0,5 adımlarına (yarım yıldız) yuvarlanır; değerlendirme sayısı 3'ten azsa average_rating null
  (review_count yine döner). Hiç değerlendirmesi olmayan mentör: null ve 0.
- min_rating (1-5, ondalık olabilir) yanıttaki yuvarlanmış değere uygulanır; ortalaması
  null olan mentör elenir. Filtre yokken herkes listelenir.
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


@pytest.mark.parametrize(
    ("ratings", "shown"),
    [
        ([5, 4, 4], 4.5),     # 4.33 → 4.5
        ([4, 4, 4, 5], 4.5),  # 4.25 → 4.5 (yarım yukarı)
        ([4, 4, 4, 4, 5], 4.0),  # 4.2 → 4.0
        ([2, 2, 3], 2.5),     # 2.33 → 2.5
        ([5, 5, 5], 5.0),
    ],
)
def test_average_is_rounded_to_half_star(client, session_factory, data, ratings, shown):
    add_reviews(session_factory, data["ayse"], data["mehmet"], ratings)

    (result,) = search(client, data["mehmet"])

    assert result["review_count"] == len(ratings)
    assert result["average_rating"] == shown


def test_average_is_hidden_below_three_reviews(client, session_factory, data):
    zeynep, _ = add_mentor(session_factory, "Zeynep")
    add_mentor(session_factory, "Puansiz")
    add_reviews(session_factory, data["ayse"], data["mehmet"], [5, 2])  # 2 değerlendirme
    add_reviews(session_factory, zeynep, data["mehmet"], [4, 4, 5])

    assert by_name(search(client, data["mehmet"])) == {
        "Ayşe Test": (None, 2),  # sayı döner, ortalama gizli
        "Zeynep": (4.5, 3),
        "Puansiz": (None, 0),
    }


def test_average_is_per_mentor(client, session_factory, data):
    zeynep, _ = add_mentor(session_factory, "Zeynep")
    add_reviews(session_factory, data["ayse"], data["mehmet"], [5, 3, 4])
    add_reviews(session_factory, zeynep, data["mehmet"], [2, 2, 3])

    assert by_name(search(client, data["mehmet"])) == {"Ayşe Test": (4.0, 3), "Zeynep": (2.5, 3)}


def test_min_rating_uses_shown_rounded_average(client, session_factory, data):
    zeynep, _ = add_mentor(session_factory, "Zeynep")
    az, _ = add_mentor(session_factory, "Az")
    add_reviews(session_factory, data["ayse"], data["mehmet"], [5, 4, 4, 4])  # 4.25 → 4.5
    add_reviews(session_factory, zeynep, data["mehmet"], [5, 5, 4, 5, 5])     # 4.8 → 5.0
    add_reviews(session_factory, az, data["mehmet"], [5, 5])                  # eşik altı → null

    # Ham 4.25 < 4.5 ama gösterilen 4.5 ≥ 4.5: filtre gösterilen değere uygulanır.
    assert set(by_name(search(client, data["mehmet"], min_rating=4.5))) == {"Ayşe Test", "Zeynep"}
    assert set(by_name(search(client, data["mehmet"], min_rating=4.51))) == {"Zeynep"}
    assert set(by_name(search(client, data["mehmet"], min_rating=5))) == {"Zeynep"}  # sınır dahil
    # Eşik altı mentör filtreyle hiç gelmez; filtre yokken listelenir.
    assert "Az" not in by_name(search(client, data["mehmet"], min_rating=1))
    assert by_name(search(client, data["mehmet"]))["Az"] == (None, 2)


def test_min_rating_combines_with_time_filter(client, session_factory, data):
    zeynep, _ = add_mentor(session_factory, "Zeynep")
    add_reviews(session_factory, data["ayse"], data["mehmet"], [5, 5, 5])
    add_reviews(session_factory, zeynep, data["mehmet"], [5, 5, 5])
    add_slot(session_factory, zeynep, TOMORROW_10)  # yalnız Zeynep'in aralıkta boş slotu var

    results = search(client, data["mehmet"], min_rating=4, **window())

    assert by_name(results) == {"Zeynep": (5.0, 3)}


def test_reviews_of_any_course_count_for_mentor(client, session_factory, data):
    """Ortalama mentörün tüm değerlendirmeleridir; aranan derse göre değişmez."""
    add_reviews(session_factory, data["ayse"], data["mehmet"], [3, 5, 4])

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
