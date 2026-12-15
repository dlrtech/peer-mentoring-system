"""Hesap Yönetimi (Faz 5, UC-1) Genişletilmiş QA Sınır Testleri.

Mevcut test_account_api.py testlerine ek olarak bağımsız QA sınır koşullarını
(eski JWT geçersizliği, isim uzunluk/unicode sınırları, kapatılmış mentöre
doğrudan slot ID ile randevu engeli, eksik/boş gövde doğrulaması) test eder.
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
from app.models import (
    Course,
    MentorAvailabilitySlot,
    MentorCourse,
    MentorProfile,
    User,
)
from app.security.password import hash_password
from app.security.rate_limit import ALL_LIMITERS
from app.security.token import create_access_token

PASSWORD = "GucluParola123"
NOW = datetime.now(timezone.utc).replace(microsecond=0)


@pytest.fixture(autouse=True)
def settings(monkeypatch):
    monkeypatch.setenv("SECRET_KEY", "test-secret-key-test-secret-key-0123456789")
    monkeypatch.setenv("ALGORITHM", "HS256")
    monkeypatch.setenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30")
    for limiter in ALL_LIMITERS:
        limiter.reset()


@pytest.fixture()
def session_factory():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    yield factory
    Base.metadata.drop_all(engine)


@pytest.fixture()
def client(session_factory):
    def override_get_db():
        db = session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def _create_user(session_factory, email: str, full_name: str = "Hilal Kaya", verified: bool = True) -> dict:
    with session_factory() as db:
        user = User(
            email=email,
            password_hash=hash_password(PASSWORD),
            full_name=full_name,
            is_verified=verified,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        token = create_access_token(user_id=user.id)
        return {"id": user.id, "email": user.email, "token": token}


def _auth(user_dict: dict) -> dict:
    return {"Authorization": f"Bearer {user_dict['token']}"}


def test_qa_deleted_account_jwt_immediately_rejected_across_endpoints(client, session_factory):
    """Hesap kapatıldıktan sonra elde kalan eski JWT token hiçbir korumalı uçta geçerli olmamalıdır."""
    user = _create_user(session_factory, "eski.token@istun.edu.tr")
    headers = _auth(user)

    res_del = client.post("/auth/delete-account", json={"password": PASSWORD}, headers=headers)
    assert res_del.status_code == 200

    assert client.get("/auth/me", headers=headers).status_code == 401
    assert client.patch("/auth/me", json={"full_name": "Yeni Ad"}, headers=headers).status_code == 401
    assert client.post(
        "/auth/change-password",
        json={"current_password": PASSWORD, "new_password": "YeniSifre999"},
        headers=headers,
    ).status_code == 401


@pytest.mark.parametrize(
    "invalid_name",
    [
        "A",
        "   ",
        "A" * 101,
        "Hilal\u200bKaya",
    ],
)
def test_qa_update_name_length_and_invisible_char_boundaries(client, session_factory, invalid_name):
    """1 karakter, yalnızca boşluk, 101 karakter ve görünmez unicode karakter içeren adlar reddedilmelidir."""
    user = _create_user(session_factory, "sinir.ad@istun.edu.tr")
    res = client.patch("/auth/me", json={"full_name": invalid_name}, headers=_auth(user))
    assert res.status_code == 422


def test_qa_update_name_exact_min_2_and_max_100_chars(client, session_factory):
    """Tam 2 karakter ve tam 100 karakter uzunluğundaki geçerli isimler kabul edilmelidir."""
    user = _create_user(session_factory, "tam.sinir@istun.edu.tr")

    res_min = client.patch("/auth/me", json={"full_name": "Su"}, headers=_auth(user))
    assert res_min.status_code == 200
    assert res_min.json()["full_name"] == "Su"

    long_name = "A" * 100
    res_max = client.patch("/auth/me", json={"full_name": long_name}, headers=_auth(user))
    assert res_max.status_code == 200
    assert res_max.json()["full_name"] == long_name


def test_qa_cannot_book_slot_of_deleted_mentor_by_direct_id(client, session_factory):
    """Mentör hesabını kapattıktan sonra eski slot ID bilinse dahi doğrudan randevu alınamamalıdır."""
    mentor = _create_user(session_factory, "silinen.mentor@istun.edu.tr", "Silinen Mentör")
    mentee = _create_user(session_factory, "aktif.mentee@istun.edu.tr", "Aktif Öğrenci")

    with session_factory() as db:
        course = Course(code="BYM401", name="Yazılım Kalite")
        db.add(course)
        db.flush()

        profile = MentorProfile(user_id=mentor["id"], bio="Test bio", department="Yazılım Mühendisliği")
        db.add(profile)
        db.flush()

        mc = MentorCourse(mentor_id=profile.id, course_id=course.id)
        slot = MentorAvailabilitySlot(
            mentor_user_id=mentor["id"],
            starts_at=NOW + timedelta(days=2),
            ends_at=NOW + timedelta(days=2, hours=1),
        )
        db.add_all([mc, slot])
        db.commit()
        slot_id = slot.id
        course_id = course.id

    del_res = client.post("/auth/delete-account", json={"password": PASSWORD}, headers=_auth(mentor))
    assert del_res.status_code == 200

    book_res = client.post(
        "/appointments",
        json={"slot_id": slot_id, "course_id": course_id, "request_note": "Deneme"},
        headers=_auth(mentee),
    )
    assert book_res.status_code in (400, 404, 409)


@pytest.mark.parametrize("payload", [{}, {"password": ""}])
def test_qa_delete_account_empty_or_missing_password_rejected(client, session_factory, payload):
    """Hesap kapatma isteğinde parola boş veya eksik gönderilirse 422 dönmeli ve hesap korunmalıdır."""
    user = _create_user(session_factory, "bos.parola@istun.edu.tr")
    res = client.post("/auth/delete-account", json=payload, headers=_auth(user))
    assert res.status_code == 422
    assert client.get("/auth/me", headers=_auth(user)).status_code == 200
