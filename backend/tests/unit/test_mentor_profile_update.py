"""Mentör profili düzenleme ve ders çıkarma API testleri.

PATCH /mentors/profile ve DELETE /mentors/courses/{course_id}.
Gerçek PostgreSQL gerekmez: get_db bağımlılığı bellek içi SQLite ile değiştirilir.
"""

import os

os.environ.setdefault("DATABASE_URL", "sqlite://")

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import Session, sessionmaker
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
def other_headers(session_factory):
    return make_headers(session_factory, "diger@university.edu.tr")


@pytest.fixture()
def sample_courses(session_factory):
    db = session_factory()
    c1 = Course(code="BYM308", name="Yapay Zekaya Giriş", description=None)
    c2 = Course(code="BYM447", name="Makine Öğrenmesi", description="Temel ML")
    db.add_all([c1, c2])
    db.commit()
    db.refresh(c1)
    db.refresh(c2)
    ids = (c1.id, c2.id)
    db.close()
    return ids


def create_profile(client, headers):
    res = client.post("/mentors/profile", json=PROFILE, headers=headers)
    assert res.status_code == 201


def add_course(client, headers, course_id):
    res = client.post("/mentors/courses", json={"course_id": course_id}, headers=headers)
    assert res.status_code == 201


# ---------- PATCH /mentors/profile ----------


def test_update_profile_updates_both_fields(client, auth_headers):
    create_profile(client, auth_headers)

    res = client.patch(
        "/mentors/profile",
        json={"bio": "Yeni tanıtım", "department": "Yazılım Mühendisliği"},
        headers=auth_headers,
    )

    assert res.status_code == 200
    body = res.json()
    assert body["bio"] == "Yeni tanıtım"
    assert body["department"] == "Yazılım Mühendisliği"

    saved = client.get("/mentors/profile", headers=auth_headers).json()
    assert saved["bio"] == "Yeni tanıtım"
    assert saved["department"] == "Yazılım Mühendisliği"


def test_update_profile_partial_update_keeps_other_field(client, auth_headers):
    create_profile(client, auth_headers)

    res = client.patch("/mentors/profile", json={"bio": "Sadece tanıtım değişti"}, headers=auth_headers)

    assert res.status_code == 200
    assert res.json()["bio"] == "Sadece tanıtım değişti"
    assert res.json()["department"] == PROFILE["department"]


def test_update_profile_keeps_courses(client, auth_headers, sample_courses):
    c1_id, _ = sample_courses
    create_profile(client, auth_headers)
    add_course(client, auth_headers, c1_id)

    res = client.patch("/mentors/profile", json={"department": "Yazılım Mühendisliği"}, headers=auth_headers)

    assert res.status_code == 200
    assert [c["code"] for c in res.json()["courses"]] == ["BYM308"]


def test_update_profile_strips_whitespace(client, auth_headers):
    create_profile(client, auth_headers)

    res = client.patch("/mentors/profile", json={"bio": "  Boşluklu tanıtım  "}, headers=auth_headers)

    assert res.status_code == 200
    assert res.json()["bio"] == "Boşluklu tanıtım"


def test_update_profile_without_profile_returns_404(client, auth_headers):
    res = client.patch("/mentors/profile", json={"bio": "Tanıtım"}, headers=auth_headers)

    assert res.status_code == 404
    assert res.json()["detail"] == "Mentör profili bulunamadı."


def test_update_profile_empty_body_returns_422(client, auth_headers):
    create_profile(client, auth_headers)

    res = client.patch("/mentors/profile", json={}, headers=auth_headers)

    assert res.status_code == 422


@pytest.mark.parametrize(
    "payload",
    [
        {"bio": ""},
        {"bio": "   "},
        {"bio": "a" * 501},
        {"bio": 123},
        {"department": "A"},
        {"department": " a "},
        {"department": "d" * 101},
        {"extra_field": "yasak"},
    ],
)
def test_update_profile_invalid_values_return_422(client, auth_headers, payload):
    create_profile(client, auth_headers)

    res = client.patch("/mentors/profile", json=payload, headers=auth_headers)

    assert res.status_code == 422
    saved = client.get("/mentors/profile", headers=auth_headers).json()
    assert saved["bio"] == PROFILE["bio"]
    assert saved["department"] == PROFILE["department"]


def test_update_profile_boundary_values_are_accepted(client, auth_headers):
    create_profile(client, auth_headers)

    low = client.patch("/mentors/profile", json={"bio": "a", "department": "d" * 100}, headers=auth_headers)
    assert low.status_code == 200

    high = client.patch("/mentors/profile", json={"bio": "a" * 500, "department": "AB"}, headers=auth_headers)
    assert high.status_code == 200


def test_update_profile_same_values_does_not_commit(client, auth_headers, monkeypatch):
    create_profile(client, auth_headers)

    commits = []
    original_commit = Session.commit

    def counting_commit(self):
        commits.append(1)
        return original_commit(self)

    monkeypatch.setattr(Session, "commit", counting_commit)

    res = client.patch("/mentors/profile", json=PROFILE, headers=auth_headers)

    assert res.status_code == 200
    assert res.json()["bio"] == PROFILE["bio"]
    assert res.json()["department"] == PROFILE["department"]
    assert commits == []


def test_update_profile_changed_value_commits_once(client, auth_headers, monkeypatch):
    create_profile(client, auth_headers)

    commits = []
    original_commit = Session.commit

    def counting_commit(self):
        commits.append(1)
        return original_commit(self)

    monkeypatch.setattr(Session, "commit", counting_commit)

    res = client.patch("/mentors/profile", json={"bio": "Yeni tanıtım"}, headers=auth_headers)

    assert res.status_code == 200
    assert res.json()["bio"] == "Yeni tanıtım"
    assert len(commits) == 1

def test_update_profile_requires_auth(client):
    res = client.patch("/mentors/profile", json={"bio": "Tanıtım"})

    assert res.status_code == 401


def test_update_profile_unverified_user_returns_403(client, session_factory):
    headers = make_headers(session_factory, "dogrulanmamis@university.edu.tr", verified=False)

    res = client.patch("/mentors/profile", json={"bio": "Tanıtım"}, headers=headers)

    assert res.status_code == 403


# ---------- DELETE /mentors/courses/{course_id} ----------


def test_remove_course_success(client, auth_headers, sample_courses):
    c1_id, c2_id = sample_courses
    create_profile(client, auth_headers)
    add_course(client, auth_headers, c1_id)
    add_course(client, auth_headers, c2_id)

    res = client.delete(f"/mentors/courses/{c1_id}", headers=auth_headers)

    assert res.status_code == 204
    assert res.content == b""

    courses = client.get("/mentors/profile", headers=auth_headers).json()["courses"]
    assert [c["code"] for c in courses] == ["BYM447"]

    catalog = client.get("/courses", headers=auth_headers).json()
    assert len(catalog) == 2


def test_remove_course_not_in_profile_returns_404(client, auth_headers, sample_courses):
    c1_id, _ = sample_courses
    create_profile(client, auth_headers)

    res = client.delete(f"/mentors/courses/{c1_id}", headers=auth_headers)

    assert res.status_code == 404
    assert res.json()["detail"] == "Bu ders mentör profilinde bulunamadı."


def test_remove_course_without_profile_returns_404(client, auth_headers, sample_courses):
    c1_id, _ = sample_courses

    res = client.delete(f"/mentors/courses/{c1_id}", headers=auth_headers)

    assert res.status_code == 404
    assert res.json()["detail"] == "Mentör profili bulunamadı."


def test_remove_course_twice_returns_404(client, auth_headers, sample_courses):
    c1_id, _ = sample_courses
    create_profile(client, auth_headers)
    add_course(client, auth_headers, c1_id)

    first = client.delete(f"/mentors/courses/{c1_id}", headers=auth_headers)
    second = client.delete(f"/mentors/courses/{c1_id}", headers=auth_headers)

    assert first.status_code == 204
    assert second.status_code == 404


@pytest.mark.parametrize("course_id", ["0", "-1", "abc"])
def test_remove_course_invalid_id_returns_422(client, auth_headers, course_id):
    create_profile(client, auth_headers)

    res = client.delete(f"/mentors/courses/{course_id}", headers=auth_headers)

    assert res.status_code == 422


def test_remove_course_requires_auth(client):
    res = client.delete("/mentors/courses/1")

    assert res.status_code == 401

def test_remove_course_unverified_user_returns_403(client, session_factory):
    headers = make_headers(session_factory, "dogrulanmamis@university.edu.tr", verified=False)

    res = client.delete("/mentors/courses/1", headers=headers)

    assert res.status_code == 403


def test_remove_course_of_another_mentor_returns_404(client, auth_headers, other_headers, sample_courses):
    c1_id, _ = sample_courses
    create_profile(client, auth_headers)
    create_profile(client, other_headers)
    add_course(client, auth_headers, c1_id)

    res = client.delete(f"/mentors/courses/{c1_id}", headers=other_headers)

    assert res.status_code == 404
    courses = client.get("/mentors/profile", headers=auth_headers).json()["courses"]
    assert [c["code"] for c in courses] == ["BYM308"]


def test_remove_course_then_add_again_works(client, auth_headers, sample_courses):
    c1_id, _ = sample_courses
    create_profile(client, auth_headers)
    add_course(client, auth_headers, c1_id)

    removed = client.delete(f"/mentors/courses/{c1_id}", headers=auth_headers)
    assert removed.status_code == 204

    add_course(client, auth_headers, c1_id)
    courses = client.get("/mentors/profile", headers=auth_headers).json()["courses"]
    assert [c["code"] for c in courses] == ["BYM308"]