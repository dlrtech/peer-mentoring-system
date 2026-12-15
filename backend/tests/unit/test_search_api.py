"""GET /mentors/search testleri (UC-3; T04, F3-02, T18 kısmi).

Gerçek PostgreSQL gerekmez: get_db bağımlılığı bellek içi SQLite ile değiştirilir.
"""

import os

os.environ.setdefault("DATABASE_URL", "sqlite://")

from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app
from app.models import Course, MentorCourse, MentorProfile, User
from app.models.appointment import Appointment
from app.models.mentor_availability_slot import MentorAvailabilitySlot
from app.security.token import create_access_token


@pytest.fixture(autouse=True)
def token_settings(monkeypatch):
    monkeypatch.setenv("SECRET_KEY", "test-secret-key-test-secret-key-0123456789")
    monkeypatch.setenv("ALGORITHM", "HS256")
    monkeypatch.setenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30")


@pytest.fixture()
def session_factory():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    yield sessionmaker(bind=engine, autoflush=False, autocommit=False)
    engine.dispose()


@pytest.fixture()
def client(session_factory):
    def override_get_db():
        db = session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    yield TestClient(app)
    app.dependency_overrides.clear()


@pytest.fixture()
def data(session_factory):
    """Ayşe: doğrulanmış mentor (Matematik I, Matematik II, İşletim Sistemleri).
    Mehmet: doğrulanmış, mentor değil. Can: doğrulanmamış mentor (Matematik I)."""
    db = session_factory()
    mat1 = Course(code="MAT101", name="Matematik I")
    mat2 = Course(code="MAT102", name="Matematik II")
    os_ = Course(code="BIL301", name="İşletim Sistemleri")
    ayse = User(full_name="Ayşe Test", email="ayse@example.com", password_hash="x", is_verified=True)
    mehmet = User(full_name="Mehmet Test", email="mehmet@example.com", password_hash="x", is_verified=True)
    can = User(full_name="Can Test", email="can@example.com", password_hash="x", is_verified=False)
    db.add_all([mat1, mat2, os_, ayse, mehmet, can])
    db.flush()

    ayse_profile = MentorProfile(user_id=ayse.id, bio="Matematik dersi verebilirim.", department="Yazılım Mühendisliği")
    can_profile = MentorProfile(user_id=can.id, bio="Ben de veririm.", department="Yazılım Mühendisliği")
    db.add_all([ayse_profile, can_profile])
    db.flush()

    db.add_all([
        MentorCourse(mentor_id=ayse_profile.id, course_id=mat1.id),
        MentorCourse(mentor_id=ayse_profile.id, course_id=mat2.id),
        MentorCourse(mentor_id=ayse_profile.id, course_id=os_.id),
        MentorCourse(mentor_id=can_profile.id, course_id=mat1.id),
    ])
    db.commit()
    ids = {"ayse": ayse.id, "mehmet": mehmet.id, "can": can.id, "ayse_profile": ayse_profile.id}
    db.close()
    return ids


def search(client, user_id, course_name):
    headers = {"Authorization": f"Bearer {create_access_token(user_id)}"} if user_id else {}
    return client.get("/mentors/search", params={"course_name": course_name}, headers=headers)


def test_search_without_token_returns_401(client, data):
    assert search(client, None, "matematik").status_code == 401


def test_unverified_user_gets_403(client, data):
    assert search(client, data["can"], "matematik").status_code == 403


@pytest.mark.parametrize("course_name", ["", "   ", "x" * 101])
def test_invalid_course_name_returns_422(client, data, course_name):
    assert search(client, data["mehmet"], course_name).status_code == 422


def test_no_match_returns_empty_list(client, data):
    response = search(client, data["mehmet"], "olmayanders")
    assert response.status_code == 200
    assert response.json() == []


def test_match_returns_mentor_once_with_contract_fields(client, data):
    response = search(client, data["mehmet"], "matematik")
    assert response.status_code == 200
    body = response.json()
    # İki dersi eşleşse de Ayşe bir kez döner; doğrulanmamış Can hiç dönmez.
    assert len(body) == 1
    result = body[0]
    assert set(result) == {"mentor_id", "full_name", "department", "bio", "courses", "average_rating", "review_count"}
    assert result["mentor_id"] == data["ayse_profile"]
    assert result["full_name"] == "Ayşe Test"
    assert {c["code"] for c in result["courses"]} == {"MAT101", "MAT102", "BIL301"}
    assert set(result["courses"][0]) == {"id", "code", "name"}


def test_own_profile_is_excluded(client, data):
    response = search(client, data["ayse"], "matematik")
    assert response.status_code == 200
    assert response.json() == []


@pytest.mark.parametrize("course_name", ["MATEMAT", "sistemleri", "SISTEMLERI", "SİSTEMLERİ", "işletim", "İŞLETİM"])
def test_case_insensitive_including_turkish_i(client, data, course_name):
    body = search(client, data["mehmet"], course_name).json()
    assert [r["full_name"] for r in body] == ["Ayşe Test"]


@pytest.mark.parametrize("course_name", ["%", "_"])
def test_like_wildcards_are_literal(client, data, course_name):
    assert search(client, data["mehmet"], course_name).json() == []

def test_search_response_does_not_include_letter_grade(client, session_factory, data):
    db = session_factory()
    mentor_course = db.query(MentorCourse).filter_by(mentor_id=data["ayse_profile"]).first()
    mentor_course.letter_grade = "AA"
    db.commit()
    db.close()

    response = search(client, data["mehmet"], "matematik")

    assert response.status_code == 200
    result = response.json()[0]
    assert set(result) == {"mentor_id", "full_name", "department", "bio", "courses", "average_rating", "review_count"}
    for course in result["courses"]:
        assert set(course) == {"id", "code", "name"}
        assert "letter_grade" not in course


# Sınır değer analizi: 1 ve 100 karakterlik aramalar kabul edilmeli.
def test_one_character_query_is_accepted(client, data):
    response = search(client, data["mehmet"], "m")
    assert response.status_code == 200
    assert [r["full_name"] for r in response.json()] == ["Ayşe Test"]


def test_hundred_character_query_is_accepted(client, data):
    response = search(client, data["mehmet"], "m" + "x" * 99)
    assert response.status_code == 200
    assert response.json() == []


# --- Saat filtresi (Faz 4, docs/api-contract.md §17) ---------------------------------

TOMORROW_10 = (datetime.now(timezone.utc) + timedelta(days=1)).replace(
    hour=10, minute=0, second=0, microsecond=0
)


def add_slot(session_factory, mentor_user_id, starts_at, minutes=60, active=True):
    db = session_factory()
    slot = MentorAvailabilitySlot(
        mentor_user_id=mentor_user_id,
        starts_at=starts_at,
        ends_at=starts_at + timedelta(minutes=minutes),
        is_active=active,
    )
    db.add(slot)
    db.commit()
    slot_id = slot.id
    db.close()
    return slot_id


def window(start_offset_minutes=-60, end_offset_minutes=180):
    return {
        "available_from": (TOMORROW_10 + timedelta(minutes=start_offset_minutes)).isoformat(),
        "available_to": (TOMORROW_10 + timedelta(minutes=end_offset_minutes)).isoformat(),
    }


def search_in_window(client, user_id, params):
    headers = {"Authorization": f"Bearer {create_access_token(user_id)}"}
    return client.get(
        "/mentors/search", params={"course_name": "matematik", **params}, headers=headers
    )


def test_time_filter_returns_mentor_with_free_slot_in_window(client, session_factory, data):
    add_slot(session_factory, data["ayse"], TOMORROW_10)  # 10:00-11:00, aralık 09:00-13:00
    response = search_in_window(client, data["mehmet"], window())
    assert response.status_code == 200
    assert [r["full_name"] for r in response.json()] == ["Ayşe Test"]


def test_time_filter_requires_slot_fully_inside_window(client, session_factory, data):
    add_slot(session_factory, data["ayse"], TOMORROW_10)  # 10:00-11:00
    # Aralık 10:30-13:00: slot kısmen dışarıda kaldığı için eşleşmez.
    assert search_in_window(client, data["mehmet"], window(30, 180)).json() == []


def test_time_filter_ignores_taken_inactive_and_past_slots(client, session_factory, data):
    taken = add_slot(session_factory, data["ayse"], TOMORROW_10)
    add_slot(session_factory, data["ayse"], TOMORROW_10 + timedelta(hours=1), active=False)
    db = session_factory()
    db.add(Appointment(slot_id=taken, mentee_user_id=data["mehmet"], course_id=1, status="pending"))
    db.commit()
    db.close()
    assert search_in_window(client, data["mehmet"], window()).json() == []

    past = datetime.now(timezone.utc) - timedelta(hours=2)
    add_slot(session_factory, data["ayse"], past)
    params = {
        "available_from": (past - timedelta(hours=1)).isoformat(),
        "available_to": (past + timedelta(hours=2)).isoformat(),
    }
    assert search_in_window(client, data["mehmet"], params).json() == []


def test_time_filter_slot_reopens_after_rejection(client, session_factory, data):
    slot = add_slot(session_factory, data["ayse"], TOMORROW_10)
    db = session_factory()
    db.add(Appointment(slot_id=slot, mentee_user_id=data["mehmet"], course_id=1, status="rejected"))
    db.commit()
    db.close()
    assert [r["full_name"] for r in search_in_window(client, data["mehmet"], window()).json()] == ["Ayşe Test"]


def test_without_time_filter_search_is_unchanged(client, session_factory, data):
    # Hiç slotu olmayan mentör, filtre verilmeyince Faz 3'teki gibi listelenir.
    headers = {"Authorization": f"Bearer {create_access_token(data['mehmet'])}"}
    response = client.get("/mentors/search", params={"course_name": "matematik"}, headers=headers)
    assert [r["full_name"] for r in response.json()] == ["Ayşe Test"]


@pytest.mark.parametrize("params", [
    {"available_from": "2030-01-10T09:00:00+03:00"},                                   # yalnız biri
    {"available_to": "2030-01-10T18:00:00+03:00"},                                     # yalnız diğeri
    {"available_from": "2030-01-10T09:00:00", "available_to": "2030-01-10T18:00:00"},   # saat dilimi yok
    {"available_from": "2030-01-10T18:00:00Z", "available_to": "2030-01-10T09:00:00Z"}, # ters aralık
])
def test_time_filter_invalid_params_return_422(client, data, params):
    assert search_in_window(client, data["mehmet"], params).status_code == 422
