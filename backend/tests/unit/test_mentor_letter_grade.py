"""Mentör ders harf notu API testleri.

POST /mentors/courses isteğine isteğe bağlı letter_grade alanı ve
GET /mentors/profile yanıtında notun görünmesi.
Gerçek PostgreSQL gerekmez: get_db bağımlılığı bellek içi SQLite ile değiştirilir.
"""

import os

os.environ.setdefault("DATABASE_URL", "sqlite://")

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app
from app.models import Course, User
from app.security.token import create_access_token

PROFILE = {
    "bio": "Algoritma dersinde yardımcı olabilirim.",
    "department": "Bilgisayar Mühendisliği",
}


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


def make_headers(session_factory, email, verified=True):
    db = session_factory()
    user = User(
        full_name="Test Kullanıcı",
        email=email,
        password_hash="hashed-password",
        is_verified=verified,
    )
    db.add(user)
    db.commit()
    db.refresh(user)
    token = create_access_token(user.id)
    db.close()
    return {"Authorization": f"Bearer {token}"}


@pytest.fixture()
def auth_headers(session_factory):
    return make_headers(session_factory, "mentor@university.edu.tr")


@pytest.fixture()
def course_id(session_factory):
    db = session_factory()
    course = Course(code="BIL201", name="Algoritmalar")
    db.add(course)
    db.commit()
    db.refresh(course)
    value = course.id
    db.close()
    return value


@pytest.fixture()
def profile_headers(client, auth_headers):
    response = client.post("/mentors/profile", json=PROFILE, headers=auth_headers)
    assert response.status_code == 201
    return auth_headers


def test_add_course_without_grade_keeps_grade_none(client, profile_headers, course_id):
    response = client.post(
        "/mentors/courses", json={"course_id": course_id}, headers=profile_headers
    )

    assert response.status_code == 201
    assert response.json()["letter_grade"] is None


@pytest.mark.parametrize("grade", ["AA", "BA", "BB", "CB", "CC"])
def test_add_course_with_valid_grade(client, profile_headers, course_id, grade):
    response = client.post(
        "/mentors/courses",
        json={"course_id": course_id, "letter_grade": grade},
        headers=profile_headers,
    )

    assert response.status_code == 201
    assert response.json()["letter_grade"] == grade


@pytest.mark.parametrize("grade", ["DC", "DD", "FD", "FF", "AB", "aa", "A", "", "AAA"])
def test_add_course_with_invalid_grade_returns_422(
    client, profile_headers, course_id, grade
):
    response = client.post(
        "/mentors/courses",
        json={"course_id": course_id, "letter_grade": grade},
        headers=profile_headers,
    )

    assert response.status_code == 422


def test_add_course_with_non_string_grade_returns_422(
    client, profile_headers, course_id
):
    response = client.post(
        "/mentors/courses",
        json={"course_id": course_id, "letter_grade": 5},
        headers=profile_headers,
    )

    assert response.status_code == 422


def test_profile_shows_letter_grade_in_courses(client, profile_headers, course_id):
    client.post(
        "/mentors/courses",
        json={"course_id": course_id, "letter_grade": "BA"},
        headers=profile_headers,
    )

    response = client.get("/mentors/profile", headers=profile_headers)

    assert response.status_code == 200
    courses = response.json()["courses"]
    assert len(courses) == 1
    assert courses[0]["code"] == "BIL201"
    assert courses[0]["letter_grade"] == "BA"


def test_profile_shows_none_grade_when_not_given(client, profile_headers, course_id):
    client.post(
        "/mentors/courses", json={"course_id": course_id}, headers=profile_headers
    )

    response = client.get("/mentors/profile", headers=profile_headers)

    assert response.json()["courses"][0]["letter_grade"] is None


def test_duplicate_course_with_grade_still_returns_409(
    client, profile_headers, course_id
):
    body = {"course_id": course_id, "letter_grade": "AA"}
    client.post("/mentors/courses", json=body, headers=profile_headers)

    response = client.post("/mentors/courses", json=body, headers=profile_headers)

    assert response.status_code == 409


def test_add_course_with_grade_requires_profile(client, auth_headers, course_id):
    response = client.post(
        "/mentors/courses",
        json={"course_id": course_id, "letter_grade": "AA"},
        headers=auth_headers,
    )

    assert response.status_code == 404

def test_add_course_with_explicit_null_grade(client, profile_headers, course_id):
    response = client.post(
        "/mentors/courses",
        json={"course_id": course_id, "letter_grade": None},
        headers=profile_headers,
    )

    assert response.status_code == 201
    assert response.json()["letter_grade"] is None

    profile = client.get("/mentors/profile", headers=profile_headers).json()
    assert profile["courses"][0]["letter_grade"] is None


def test_add_course_with_extra_field_returns_422(client, profile_headers, course_id):
    response = client.post(
        "/mentors/courses",
        json={"course_id": course_id, "letter_grade": "AA", "not": "yasak"},
        headers=profile_headers,
    )

    assert response.status_code == 422

    profile = client.get("/mentors/profile", headers=profile_headers).json()
    assert profile["courses"] == []


def test_duplicate_course_with_different_grade_returns_409(
    client, profile_headers, course_id
):
    first = client.post(
        "/mentors/courses",
        json={"course_id": course_id, "letter_grade": "AA"},
        headers=profile_headers,
    )
    second = client.post(
        "/mentors/courses",
        json={"course_id": course_id, "letter_grade": "BA"},
        headers=profile_headers,
    )

    assert first.status_code == 201
    assert second.status_code == 409

    profile = client.get("/mentors/profile", headers=profile_headers).json()
    assert len(profile["courses"]) == 1
    assert profile["courses"][0]["letter_grade"] == "AA"

