"""Hesap yönetimi testleri (Faz 5, UC-1): ad güncelleme, parola değiştirme, hesap kapatma.

Gerçek PostgreSQL gerekmez: get_db bağımlılığı bellek içi SQLite ile değiştirilir.
FOR UPDATE kilitleri burada denenmez (bkz. tests/integration/test_account_postgres.py).

İzlenebilirlik (Mert'in #51 incelemesi):
- QR-10 (istek sınırlama): test_password_guessing_is_rate_limited
- QR-09 (KVKK, kişisel veri): test_delete_account_anonymizes_and_ends_session,
  test_delete_account_wrong_password_keeps_account,
  test_delete_account_removes_mentor_presence,
  test_email_can_be_registered_again_after_deletion
- QR-02 / F3-03 (token iptali, Mert'in #51 incelemesi madde 1):
  test_password_change_revokes_older_tokens, test_new_login_after_password_change_works,
  test_password_change_does_not_touch_other_users
"""

import os

os.environ.setdefault("DATABASE_URL", "sqlite://")

from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app
from app.models import (
    Appointment,
    AppointmentReview,
    Course,
    EmailVerificationToken,
    MentorAvailabilitySlot,
    MentorCourse,
    MentorProfile,
    Notification,
    User,
)
from app.security.password import hash_password, verify_password
from app.security.rate_limit import ALL_LIMITERS
from app.security.token import create_access_token

PASSWORD = "GucluParola123"
NEW_PASSWORD = "YeniParola456"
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


def add_user(db, name, email):
    user = User(
        full_name=name, email=email, password_hash=hash_password(PASSWORD), is_verified=True
    )
    db.add(user)
    db.flush()
    return user


@pytest.fixture()
def ayse(session_factory):
    with session_factory() as db:
        user_id = add_user(db, "Ayşe Yılmaz", "ayse@example.com").id
        db.commit()
    return user_id


def h(user_id):
    return {"Authorization": f"Bearer {create_access_token(user_id)}"}


def login(client, email="ayse@example.com", password=PASSWORD):
    return client.post("/auth/login", json={"email": email, "password": password})


def change_password(client, user_id, current=PASSWORD, new=NEW_PASSWORD):
    return client.post(
        "/auth/change-password",
        json={"current_password": current, "new_password": new},
        headers=h(user_id),
    )


def delete_account(client, user_id, password=PASSWORD):
    return client.post("/auth/delete-account", json={"password": password}, headers=h(user_id))


# --- Ad soyad -------------------------------------------------------------------


def test_update_name_trims_spaces(client, ayse):
    response = client.patch("/auth/me", json={"full_name": "  Ayşe   Demir "}, headers=h(ayse))

    assert response.status_code == 200
    assert response.json()["full_name"] == "Ayşe Demir"
    assert client.get("/auth/me", headers=h(ayse)).json()["full_name"] == "Ayşe Demir"


@pytest.mark.parametrize("name", ["Ayşe2 Demir", "Ayşe Demir 3", "12345", "Ayşe_Demir", "Ayşe@Demir"])
def test_update_name_rejects_digits_and_symbols(client, ayse, name):
    response = client.patch("/auth/me", json={"full_name": name}, headers=h(ayse))

    assert response.status_code == 422
    assert name not in response.text  # gönderilen değer geri döndürülmez


def test_register_rejects_digits_in_name(client):
    response = client.post(
        "/auth/register",
        json={"full_name": "Ayşe 123", "email": "yeni@example.com", "password": PASSWORD},
    )

    assert response.status_code == 422


@pytest.mark.parametrize("name", ["Ayşe Yılmaz", "Mehmet Ali Öztürk", "Ayşe-Nur Kaya", "Dilek O'Neil", "İğdır Çelik"])
def test_update_name_accepts_turkish_letters_hyphen_apostrophe(client, ayse, name):
    response = client.patch("/auth/me", json={"full_name": name}, headers=h(ayse))

    assert response.status_code == 200
    assert response.json()["full_name"] == name


@pytest.mark.parametrize(
    "body",
    [
        {"full_name": "A"},
        {"full_name": "   "},
        {"full_name": "a" * 101},
        {"full_name": "Ayşe", "email": "baska@example.com"},
        {"full_name": "Ayşe", "is_admin": True},
    ],
)
def test_update_name_rejects_invalid_body(client, ayse, body):
    assert client.patch("/auth/me", json=body, headers=h(ayse)).status_code == 422


@pytest.mark.parametrize(
    "method,url",
    [
        ("patch", "/auth/me"),
        ("post", "/auth/change-password"),
        ("post", "/auth/delete-account"),
    ],
)
def test_account_endpoints_require_login(client, method, url):
    assert getattr(client, method)(url, json={}).status_code == 401


# --- Parola ---------------------------------------------------------------------


def test_change_password_replaces_old_one(client, ayse):
    assert change_password(client, ayse).status_code == 200

    assert login(client).status_code == 401
    assert login(client, password=NEW_PASSWORD).status_code == 200


def old_token(user_id, seconds_ago=10):
    """Parola değişiminden önceki bir saniyede verilmiş token (iat saniyeye yuvarlıdır)."""
    issued = datetime.now(timezone.utc) - timedelta(seconds=seconds_ago)
    payload = {"sub": str(user_id), "iat": issued, "exp": issued + timedelta(minutes=30)}
    return jwt.encode(payload, os.environ["SECRET_KEY"], algorithm="HS256")


def test_password_change_revokes_older_tokens(client, ayse):
    stolen, own = old_token(ayse), old_token(ayse, seconds_ago=5)
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {stolen}"}).status_code == 200

    response = client.post(
        "/auth/change-password",
        json={"current_password": PASSWORD, "new_password": NEW_PASSWORD},
        headers={"Authorization": f"Bearer {own}"},
    )

    assert response.status_code == 200
    for token in (stolen, own):  # ele geçirilmiş oturum da, değişikliği yapan oturum da kapanır
        assert client.get("/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 401


def test_new_login_after_password_change_works(client, ayse):
    assert change_password(client, ayse).status_code == 200

    token = login(client, password=NEW_PASSWORD).json()["access_token"]
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {token}"}).status_code == 200


def test_password_change_does_not_touch_other_users(client, session_factory, ayse):
    db = session_factory()
    other = User(full_name="Başka Kullanıcı", email="baska@example.com",
                 password_hash=hash_password(PASSWORD), is_verified=True)
    db.add(other)
    db.commit()
    other_id = other.id
    db.close()
    other_token = old_token(other_id)

    assert change_password(client, ayse).status_code == 200
    assert client.get("/auth/me", headers={"Authorization": f"Bearer {other_token}"}).status_code == 200


def test_change_password_wrong_current_returns_400(client, ayse):
    response = change_password(client, ayse, current="yanlis-parola")

    assert response.status_code == 400
    assert response.json() == {"detail": "Mevcut parola hatalı."}
    assert login(client).status_code == 200


def test_change_password_same_as_current_returns_409(client, ayse):
    assert change_password(client, ayse, new=PASSWORD).status_code == 409


@pytest.mark.parametrize("length,expected", [(7, 422), (8, 200), (128, 200), (129, 422)])
def test_new_password_length_boundaries(client, ayse, length, expected):
    assert change_password(client, ayse, new="p" * length).status_code == expected


def test_password_guessing_is_rate_limited(client, ayse):
    # QR-10
    for _ in range(5):
        assert change_password(client, ayse, current="yanlis-parola").status_code == 400

    response = delete_account(client, ayse)

    assert response.status_code == 429
    assert int(response.headers["Retry-After"]) > 0


# --- Hesap kapatma --------------------------------------------------------------


def test_delete_account_wrong_password_keeps_account(client, session_factory, ayse):
    # QR-09
    assert delete_account(client, ayse, password="yanlis-parola").status_code == 400

    with session_factory() as db:
        user = db.get(User, ayse)
        assert user.deleted_at is None
        assert user.email == "ayse@example.com"


def test_delete_account_anonymizes_and_ends_session(client, session_factory, ayse):
    # QR-09
    with session_factory() as db:
        db.add(EmailVerificationToken(user_id=ayse, token_hash="h" * 64, expires_at=NOW))
        db.commit()

    assert delete_account(client, ayse).status_code == 200

    with session_factory() as db:
        user = db.get(User, ayse)
        assert user.deleted_at is not None
        assert user.full_name == "Silinmiş kullanıcı"
        assert user.email == f"silinmis-{ayse}@silinmis.invalid"
        assert user.is_verified is False
        assert user.is_admin is False
        assert not verify_password(PASSWORD, user.password_hash)
        assert db.scalars(select(EmailVerificationToken)).all() == []

    # Süresi dolmamış eski token artık çalışmaz, eski bilgilerle girilemez.
    assert client.get("/auth/me", headers=h(ayse)).status_code == 401
    assert login(client).status_code == 401


def test_email_can_be_registered_again_after_deletion(client, ayse):
    # QR-09
    delete_account(client, ayse)

    response = client.post(
        "/auth/register",
        json={"full_name": "Ayşe Yılmaz", "email": "ayse@example.com", "password": PASSWORD},
    )

    assert response.status_code == 201
    assert response.json()["id"] != ayse


@pytest.fixture()
def world(session_factory, ayse):
    """Ayşe mentör; Mehmet onun öğrencisi. Ayşe ayrıca Zeynep'ten ders alıyor."""
    with session_factory() as db:
        mehmet = add_user(db, "Mehmet Kaya", "mehmet@example.com")
        zeynep = add_user(db, "Zeynep Ak", "zeynep@example.com")
        course = Course(code="MAT101", name="Matematik I")
        db.add(course)
        db.flush()
        profile = MentorProfile(user_id=ayse, bio="Matematik", department="YM")
        db.add(profile)
        db.flush()
        db.add(MentorCourse(mentor_id=profile.id, course_id=course.id))

        def appointment(mentor_id, mentee_id, days, status_):
            slot = MentorAvailabilitySlot(
                mentor_user_id=mentor_id,
                starts_at=NOW + timedelta(days=days),
                ends_at=NOW + timedelta(days=days, hours=1),
            )
            db.add(slot)
            db.flush()
            item = Appointment(
                slot_id=slot.id, mentee_user_id=mentee_id, course_id=course.id, status=status_
            )
            db.add(item)
            db.flush()
            return item.id

        ids = {
            "ayse": ayse,
            "mehmet": mehmet.id,
            "zeynep": zeynep.id,
            "pending_as_mentor": appointment(ayse, mehmet.id, 1, "pending"),
            "approved_as_mentor": appointment(ayse, mehmet.id, 2, "approved"),
            "pending_as_mentee": appointment(zeynep.id, ayse, 3, "pending"),
            "past_approved": appointment(ayse, mehmet.id, -3, "approved"),
            "completed": appointment(ayse, mehmet.id, -5, "completed"),
        }
        db.commit()
    return ids


def test_delete_account_closes_upcoming_appointments_only(client, session_factory, world):
    assert delete_account(client, world["ayse"]).status_code == 200

    with session_factory() as db:
        status_of = lambda key: db.get(Appointment, world[key]).status
        assert status_of("pending_as_mentor") == "rejected"
        assert status_of("approved_as_mentor") == "cancelled"
        assert status_of("pending_as_mentee") == "cancelled"
        assert status_of("past_approved") == "approved"
        assert status_of("completed") == "completed"
        assert (
            db.get(Appointment, world["approved_as_mentor"]).cancelled_by_user_id
            == world["ayse"]
        )


def test_delete_account_clears_review_comment_but_preserves_rating_when_mentee_closes(
    client, session_factory, world
):
    with session_factory() as db:
        db.add(
            AppointmentReview(
                appointment_id=world["completed"],
                rating=5,
                comment="Çok iyi bir mentör.",
            )
        )
        db.commit()

    response = delete_account(client, world["mehmet"])
    assert response.status_code == 200

    with session_factory() as db:
        review = db.scalar(
            select(AppointmentReview).where(
                AppointmentReview.appointment_id == world["completed"]
            )
        )
        assert review is not None
        assert review.rating == 5
        assert review.comment is None


def test_delete_account_keeps_review_comment_when_mentor_closes(
    client, session_factory, world
):
    with session_factory() as db:
        db.add(
            AppointmentReview(
                appointment_id=world["completed"],
                rating=5,
                comment="Çok iyi bir mentör.",
            )
        )
        db.commit()

    response = delete_account(client, world["ayse"])
    assert response.status_code == 200

    with session_factory() as db:
        review = db.scalar(
            select(AppointmentReview).where(
                AppointmentReview.appointment_id == world["completed"]
            )
        )
        assert review is not None
        assert review.rating == 5
        assert review.comment == "Çok iyi bir mentör."


def test_delete_account_notifies_other_parties(client, session_factory, world):
    delete_account(client, world["ayse"])

    with session_factory() as db:
        recipients = sorted(db.scalars(select(Notification.recipient_user_id)).all())

    assert recipients == sorted([world["mehmet"], world["mehmet"], world["zeynep"]])


def test_delete_account_removes_mentor_presence(client, session_factory, world):
    # QR-09
    delete_account(client, world["ayse"])

    with session_factory() as db:
        assert db.scalars(select(MentorProfile)).all() == []
        assert db.scalars(select(MentorCourse)).all() == []
        slots = db.scalars(
            select(MentorAvailabilitySlot).where(
                MentorAvailabilitySlot.mentor_user_id == world["ayse"]
            )
        ).all()
        assert slots and not any(slot.is_active for slot in slots)

    search = client.get(
        "/mentors/search", params={"course_name": "Matematik"}, headers=h(world["mehmet"])
    )
    assert search.json() == []


def test_other_party_can_still_list_history(client, world):
    delete_account(client, world["ayse"])

    response = client.get("/appointments", headers=h(world["mehmet"]))

    assert response.status_code == 200
    items = response.json()["items"]
    assert len(items) == 4
    assert {item["mentor"]["full_name"] for item in items} == {"Silinmiş kullanıcı"}
