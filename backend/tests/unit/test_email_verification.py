"""E-posta doğrulama akışı testleri (Faz 4, UC-1).

Gerçek PostgreSQL ve SMTP gerekmez: bellek içi SQLite kullanılır, giden e-postalar yakalanır.
"""

import os

os.environ.setdefault("DATABASE_URL", "sqlite://")

from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app
from app.models import EmailVerificationToken, User
from app.services import email_verification

PASSWORD = "GucluParola123"
USER = {"full_name": "Ayşe Yılmaz", "email": "ayse@ornek.edu.tr", "password": PASSWORD}


@pytest.fixture(autouse=True)
def token_settings(monkeypatch):
    monkeypatch.setenv("SECRET_KEY", "test-secret-key-test-secret-key-0123456789")
    monkeypatch.setenv("ALGORITHM", "HS256")
    monkeypatch.setenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30")


@pytest.fixture()
def outbox(monkeypatch):
    sent = []
    monkeypatch.setattr(
        email_verification,
        "send_verification_email",
        lambda to, name, token: sent.append({"to": to, "token": token}),
    )
    return sent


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


def register_and_login(client):
    assert client.post("/auth/register", json=USER).status_code == 201
    login = client.post(
        "/auth/login", json={"email": USER["email"], "password": PASSWORD}
    )
    return {"Authorization": f"Bearer {login.json()['access_token']}"}


def expire_cooldown(session_factory):
    with session_factory() as db:
        for row in db.scalars(select(EmailVerificationToken)):
            row.created_at = datetime.now(timezone.utc) - timedelta(minutes=5)
        db.commit()


def test_register_sends_verification_email(client, outbox):
    client.post("/auth/register", json=USER)

    assert len(outbox) == 1
    assert outbox[0]["to"] == "ayse@ornek.edu.tr"
    assert len(outbox[0]["token"]) >= 20


def test_register_succeeds_even_if_email_sending_fails(client, monkeypatch):
    def boom(*args):
        raise RuntimeError("smtp down")

    monkeypatch.setattr(email_verification, "send_verification_email", boom)

    assert client.post("/auth/register", json=USER).status_code == 201


def test_token_is_stored_hashed(client, outbox, session_factory):
    client.post("/auth/register", json=USER)

    with session_factory() as db:
        record = db.scalar(select(EmailVerificationToken))

    assert record.token_hash != outbox[0]["token"]
    assert len(record.token_hash) == 64


def test_verify_email_marks_user_verified(client, outbox, session_factory):
    client.post("/auth/register", json=USER)

    response = client.post("/auth/verify-email", json={"token": outbox[0]["token"]})

    assert response.status_code == 200
    assert response.json()["is_verified"] is True
    assert set(response.json()) == {"id", "full_name", "email", "is_verified"}
    with session_factory() as db:
        assert db.scalar(select(User)).is_verified is True


def test_verified_user_passes_verified_endpoint(client, outbox):
    headers = register_and_login(client)
    assert client.get("/courses", headers=headers).status_code == 403

    client.post("/auth/verify-email", json={"token": outbox[0]["token"]})

    assert client.get("/courses", headers=headers).status_code == 200


def test_token_cannot_be_reused(client, outbox):
    client.post("/auth/register", json=USER)
    token = outbox[0]["token"]

    assert client.post("/auth/verify-email", json={"token": token}).status_code == 200
    second = client.post("/auth/verify-email", json={"token": token})

    assert second.status_code == 400
    assert second.json() == {"detail": "Doğrulama bağlantısı geçersiz veya süresi dolmuş."}


def test_unknown_token_returns_400(client, outbox):
    response = client.post("/auth/verify-email", json={"token": "x" * 43})

    assert response.status_code == 400


def test_expired_token_returns_400(client, outbox, session_factory):
    client.post("/auth/register", json=USER)
    with session_factory() as db:
        record = db.scalar(select(EmailVerificationToken))
        record.expires_at = datetime.now(timezone.utc) - timedelta(seconds=1)
        db.commit()

    response = client.post("/auth/verify-email", json={"token": outbox[0]["token"]})

    assert response.status_code == 400
    with session_factory() as db:
        assert db.scalar(select(User)).is_verified is False


def test_verify_email_rejects_short_or_extra_fields(client):
    assert client.post("/auth/verify-email", json={"token": "abc"}).status_code == 422
    assert (
        client.post(
            "/auth/verify-email", json={"token": "x" * 43, "is_admin": True}
        ).status_code
        == 422
    )


def test_resend_requires_login(client):
    assert client.post("/auth/resend-verification").status_code == 401


def test_resend_within_cooldown_returns_429(client, outbox):
    headers = register_and_login(client)

    response = client.post("/auth/resend-verification", headers=headers)

    assert response.status_code == 429
    assert int(response.headers["Retry-After"]) > 0
    assert len(outbox) == 1


def test_resend_sends_new_token_and_invalidates_old(client, outbox, session_factory):
    headers = register_and_login(client)
    old = outbox[0]["token"]
    expire_cooldown(session_factory)

    response = client.post("/auth/resend-verification", headers=headers)

    assert response.status_code == 200
    assert len(outbox) == 2
    assert client.post("/auth/verify-email", json={"token": old}).status_code == 400
    assert (
        client.post("/auth/verify-email", json={"token": outbox[1]["token"]}).status_code
        == 200
    )


def test_resend_daily_limit_returns_429(client, outbox, session_factory):
    headers = register_and_login(client)  # 1. e-posta (kayıt)

    for _ in range(email_verification.MAX_EMAILS_PER_DAY - 1):
        expire_cooldown(session_factory)
        assert client.post("/auth/resend-verification", headers=headers).status_code == 200
    assert len(outbox) == email_verification.MAX_EMAILS_PER_DAY

    expire_cooldown(session_factory)  # dakikalık bekleme geçti, günlük sınır kaldı
    response = client.post("/auth/resend-verification", headers=headers)

    assert response.status_code == 429
    assert int(response.headers["Retry-After"]) > 3600
    assert len(outbox) == email_verification.MAX_EMAILS_PER_DAY


def test_resend_allowed_again_after_daily_window(client, outbox, session_factory):
    headers = register_and_login(client)
    for _ in range(email_verification.MAX_EMAILS_PER_DAY - 1):
        expire_cooldown(session_factory)
        client.post("/auth/resend-verification", headers=headers)

    with session_factory() as db:
        for row in db.scalars(select(EmailVerificationToken)):
            row.created_at = datetime.now(timezone.utc) - timedelta(hours=25)
        db.commit()

    assert client.post("/auth/resend-verification", headers=headers).status_code == 200


def test_resend_for_verified_user_returns_409(client, outbox):
    headers = register_and_login(client)
    client.post("/auth/verify-email", json={"token": outbox[0]["token"]})

    response = client.post("/auth/resend-verification", headers=headers)

    assert response.status_code == 409
    assert len(outbox) == 1


@pytest.mark.parametrize("length, expected", [(19, 422), (20, 400), (128, 400), (129, 422)])
def test_verify_email_token_length_boundaries(client, length, expected):
    response = client.post("/auth/verify-email", json={"token": "x" * length})

    assert response.status_code == expected


def test_resend_without_previous_email_is_allowed(client, outbox, session_factory):
    headers = register_and_login(client)
    with session_factory() as db:
        for row in db.scalars(select(EmailVerificationToken)):
            db.delete(row)
        db.commit()

    response = client.post("/auth/resend-verification", headers=headers)

    assert response.status_code == 200
    assert len(outbox) == 2
