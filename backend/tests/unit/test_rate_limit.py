"""İstek sınırlama testleri (QR-10, T16).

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
from app.security.rate_limit import (
    LOGIN_PER_ACCOUNT,
    LOGIN_PER_IP,
    REGISTER_PER_IP,
    RateLimiter,
)

PASSWORD = "GucluParola123"
USER = {"full_name": "Ayşe Yılmaz", "email": "ayse@ornek.edu.tr", "password": PASSWORD}


@pytest.fixture(autouse=True)
def token_settings(monkeypatch):
    monkeypatch.setenv("SECRET_KEY", "test-secret-key-test-secret-key-0123456789")
    monkeypatch.setenv("ALGORITHM", "HS256")
    monkeypatch.setenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30")


@pytest.fixture()
def client():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)

    def override_get_db():
        db = factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    yield TestClient(app)
    app.dependency_overrides.clear()
    engine.dispose()


def login(client, email=USER["email"], password="YanlisParola1"):
    # TestClient tüm istekleri aynı istemci adresinden ("testclient") gönderir.
    return client.post("/auth/login", json={"email": email, "password": password})


# --- RateLimiter birim testleri (beyaz kutu) ---


class FakeClock:
    def __init__(self):
        self.now = 1000.0

    def __call__(self):
        return self.now


def test_limiter_allows_up_to_max_then_blocks():
    limiter = RateLimiter(max_calls=3, window_seconds=60, clock=FakeClock())
    assert [limiter.hit("k") for _ in range(3)] == [0, 0, 0]
    assert limiter.hit("k") == 60


def test_limiter_window_slides():
    clock = FakeClock()
    limiter = RateLimiter(max_calls=2, window_seconds=60, clock=clock)
    limiter.hit("k")
    clock.now += 30
    limiter.hit("k")
    assert limiter.hit("k") == 30  # ilk istek 30 sn sonra pencereden çıkar
    clock.now += 30
    assert limiter.hit("k") == 0


def test_limiter_keys_are_independent():
    limiter = RateLimiter(max_calls=1, window_seconds=60, clock=FakeClock())
    assert limiter.hit("a") == 0
    assert limiter.hit("b") == 0
    assert limiter.hit("a") > 0


def test_blocked_request_is_not_counted():
    clock = FakeClock()
    limiter = RateLimiter(max_calls=1, window_seconds=60, clock=clock)
    limiter.hit("k")
    clock.now += 59
    limiter.hit("k")  # reddedildi; sayılmamalı
    clock.now += 1
    assert limiter.hit("k") == 0


def test_clear_resets_single_key():
    limiter = RateLimiter(max_calls=1, window_seconds=60, clock=FakeClock())
    limiter.hit("a")
    limiter.hit("b")
    limiter.clear("a")
    assert limiter.hit("a") == 0
    assert limiter.hit("b") > 0


# --- API testleri (kara kutu) ---


def test_login_blocked_after_too_many_failures(client):
    client.post("/auth/register", json=USER)
    for _ in range(LOGIN_PER_ACCOUNT.max_calls):
        assert login(client).status_code == 401

    response = login(client)
    assert response.status_code == 429
    assert int(response.headers["Retry-After"]) > 0
    assert response.json() == {"detail": "Çok fazla deneme yapıldı. Lütfen daha sonra tekrar deneyin."}


def test_correct_password_also_blocked_while_limited(client):
    client.post("/auth/register", json=USER)
    for _ in range(LOGIN_PER_ACCOUNT.max_calls):
        login(client)
    assert login(client, password=PASSWORD).status_code == 429


def test_successful_login_resets_account_counter(client):
    client.post("/auth/register", json=USER)
    for _ in range(LOGIN_PER_ACCOUNT.max_calls - 1):
        login(client)
    assert login(client, password=PASSWORD).status_code == 200
    for _ in range(LOGIN_PER_ACCOUNT.max_calls):
        assert login(client).status_code == 401


def test_account_limit_is_per_email(client):
    for _ in range(LOGIN_PER_ACCOUNT.max_calls):
        login(client, email="a@ornek.edu.tr")
    assert login(client, email="a@ornek.edu.tr").status_code == 429
    assert login(client, email="b@ornek.edu.tr").status_code == 401


def test_ip_limit_applies_across_emails(client):
    for i in range(LOGIN_PER_IP.max_calls):
        assert login(client, email=f"u{i}@ornek.edu.tr").status_code == 401
    assert login(client, email="yeni@ornek.edu.tr").status_code == 429


def test_register_blocked_after_limit(client):
    for i in range(REGISTER_PER_IP.max_calls):
        response = client.post("/auth/register", json={**USER, "email": f"u{i}@ornek.edu.tr"})
        assert response.status_code == 201
    response = client.post("/auth/register", json={**USER, "email": "son@ornek.edu.tr"})
    assert response.status_code == 429
    assert "Retry-After" in response.headers
