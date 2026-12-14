"""Saldırı girdileriyle güvenlik testleri (F3-03 / QR-01-02 token, T18 / QR-12 SQL injection). Sorumlu: Mert.

Faz 3'te elle yapılan denemelerin (PR #2, #7, #13) otomatik hâli.
Gerçek PostgreSQL gerekmez: get_db bağımlılığı bellek içi SQLite ile değiştirilir.
"""

import os

os.environ.setdefault("DATABASE_URL", "sqlite://")

import base64
import json
from datetime import datetime, timedelta, timezone

import jwt
import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine, func, inspect, select
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app
from app.models import Course, MentorCourse, MentorProfile, User
from app.security.password import hash_password
from app.security.token import create_access_token

SECRET = "test-secret-key-test-secret-key-0123456789"
PASSWORD = "GucluParola123"


@pytest.fixture(autouse=True)
def token_settings(monkeypatch):
    monkeypatch.setenv("SECRET_KEY", SECRET)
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
    """Ayşe: doğrulanmış mentor (Matematik I). Mehmet: doğrulanmış, gerçek parola hash'i var. Can: doğrulanmamış."""
    db = session_factory()
    mat1 = Course(code="MAT101", name="Matematik I")
    ayse = User(full_name="Ayşe Test", email="ayse@example.com", password_hash="x", is_verified=True)
    mehmet = User(
        full_name="Mehmet Test",
        email="mehmet@example.com",
        password_hash=hash_password(PASSWORD),
        is_verified=True,
    )
    can = User(full_name="Can Test", email="can@example.com", password_hash="x", is_verified=False)
    db.add_all([mat1, ayse, mehmet, can])
    db.flush()
    profile = MentorProfile(user_id=ayse.id, bio="Matematik dersi verebilirim.", department="Yazılım Mühendisliği")
    db.add(profile)
    db.flush()
    db.add(MentorCourse(mentor_id=profile.id, course_id=mat1.id))
    db.commit()
    ids = {"ayse": ayse.id, "mehmet": mehmet.id, "can": can.id}
    db.close()
    return ids


def me(client, token):
    return client.get("/auth/me", headers={"Authorization": f"Bearer {token}"})


def _b64(part: dict) -> str:
    return base64.urlsafe_b64encode(json.dumps(part).encode()).rstrip(b"=").decode()


def _payload(user_id, **changes):
    now = datetime.now(timezone.utc)
    payload = {"sub": str(user_id), "iat": now, "exp": now + timedelta(minutes=30)}
    payload.update(changes)
    return {k: v for k, v in payload.items() if v is not None}


# --- F3-03: token saldırıları -------------------------------------------------


def test_valid_token_is_accepted(client, data):
    """Aşağıdaki 401'lerin token biçiminden değil saldırıdan kaynaklandığını gösteren kontrol testi."""
    assert me(client, create_access_token(data["mehmet"])).status_code == 200


def test_expired_token_returns_401(client, data):
    past = datetime.now(timezone.utc) - timedelta(minutes=1)
    token = jwt.encode(_payload(data["mehmet"], exp=past), SECRET, algorithm="HS256")
    assert me(client, token).status_code == 401


def test_token_signed_with_other_key_returns_401(client, data):
    token = jwt.encode(_payload(data["mehmet"]), "baska-bir-anahtar-baska-bir-anahtar-0123", algorithm="HS256")
    assert me(client, token).status_code == 401


def test_alg_none_token_returns_401(client, data):
    """İmzasız token (alg: none) kabul edilmemeli."""
    exp = int((datetime.now(timezone.utc) + timedelta(minutes=30)).timestamp())
    token = f"{_b64({'alg': 'none', 'typ': 'JWT'})}.{_b64({'sub': str(data['mehmet']), 'exp': exp})}."
    assert me(client, token).status_code == 401


def test_token_with_other_algorithm_returns_401(client, data):
    """Sunucu yalnızca ALGORITHM'i (HS256) kabul eder; aynı anahtarla HS512 imzalı token reddedilir."""
    token = jwt.encode(_payload(data["mehmet"]), SECRET, algorithm="HS512")
    assert me(client, token).status_code == 401


def test_tampered_payload_returns_401(client, data):
    """Geçerli token'ın sub alanı başka kullanıcıyla değiştirilirse imza tutmaz."""
    header, _, signature = create_access_token(data["mehmet"]).split(".")
    exp = int((datetime.now(timezone.utc) + timedelta(minutes=30)).timestamp())
    forged = f"{header}.{_b64({'sub': str(data['ayse']), 'exp': exp})}.{signature}"
    assert me(client, forged).status_code == 401


@pytest.mark.parametrize("missing", ["exp", "sub", "iat"])
def test_token_without_required_claim_returns_401(client, data, missing):
    token = jwt.encode(_payload(data["mehmet"], **{missing: None}), SECRET, algorithm="HS256")
    assert me(client, token).status_code == 401


@pytest.mark.parametrize("sub", ["abc", "1 OR 1=1", ""])
def test_token_with_non_integer_sub_returns_401(client, data, sub):
    token = jwt.encode(_payload(data["mehmet"], sub=sub), SECRET, algorithm="HS256")
    assert me(client, token).status_code == 401


@pytest.mark.parametrize("token", ["abc.def", "abc.def.ghi", "a.b.c.d", "...", "Bearer"])
def test_malformed_token_returns_401_not_500(client, data, token):
    assert me(client, token).status_code == 401


def test_valid_token_for_nonexistent_user_returns_401(client, data):
    """İmzası geçerli ama DB'de karşılığı olmayan kullanıcı (ör. silinmiş hesap): 500 değil 401."""
    assert me(client, create_access_token(99999)).status_code == 401


def test_token_claims_do_not_grant_verification(client, data):
    """Token'a is_verified/is_admin eklemek işe yaramaz: durum her istekte DB'den okunur (T02 → 403)."""
    token = jwt.encode(_payload(data["can"], is_verified=True, is_admin=True), SECRET, algorithm="HS256")
    response = client.get(
        "/mentors/search", params={"course_name": "matematik"}, headers={"Authorization": f"Bearer {token}"}
    )
    assert response.status_code == 403


# --- T18 / QR-12: SQL injection ------------------------------------------------

SQLI_PAYLOADS = [
    "' OR 1=1 --",
    "' OR '1'='1",
    "Matematik' OR '1'='1",
    "%' UNION SELECT email FROM users --",
    "'; DROP TABLE users; --",
    "\" OR \"\"=\"",
    "1; SELECT * FROM users",
]

LEAK_MARKERS = ["sql", "syntax", "traceback", "sqlite", "psycopg", "select "]


def _user_count(session_factory):
    with session_factory() as db:
        return db.scalar(select(func.count()).select_from(User))


def _assert_no_leak(response):
    body = response.text.lower()
    assert not any(marker in body for marker in LEAK_MARKERS), response.text


@pytest.mark.parametrize("payload", SQLI_PAYLOADS)
def test_search_sqli_returns_empty_list(client, data, session_factory, payload):
    """Girdi sorguya metin olarak gider: eşleşen ders yok → [], tüm mentorlar dönmez, tablo silinmez."""
    before = _user_count(session_factory)
    response = client.get(
        "/mentors/search",
        params={"course_name": payload},
        headers={"Authorization": f"Bearer {create_access_token(data['mehmet'])}"},
    )
    assert response.status_code == 200
    assert response.json() == []
    _assert_no_leak(response)
    assert _user_count(session_factory) == before
    assert "users" in inspect(session_factory.kw["bind"]).get_table_names()


@pytest.mark.parametrize("payload", SQLI_PAYLOADS)
def test_login_sqli_in_email_returns_422(client, data, session_factory, payload):
    before = _user_count(session_factory)
    response = client.post("/auth/login", json={"email": payload, "password": PASSWORD})
    assert response.status_code == 422
    _assert_no_leak(response)
    assert _user_count(session_factory) == before


# Biçimi geçerli e-postalar: Pydantic'ten geçip SQL sorgusuna kadar ulaşır.
SQLI_VALID_EMAILS = [
    "admin'--@example.com",
    "mehmet'--@example.com",
    "x'or'1'='1@example.com",
    "a';DROP/**/TABLE/**/users;--@example.com",
    "\"admin'--\"@example.com",
]


@pytest.mark.parametrize("email", SQLI_VALID_EMAILS)
def test_login_sqli_in_valid_format_email_returns_401(client, data, session_factory, email):
    """Girdi sorguya parametre olarak gider: böyle bir kullanıcı yok → sıradan 401, token yok, tablo duruyor."""
    before = _user_count(session_factory)
    response = client.post("/auth/login", json={"email": email, "password": PASSWORD})
    assert response.status_code == 401
    assert "access_token" not in response.json()
    _assert_no_leak(response)
    assert _user_count(session_factory) == before
    assert "users" in inspect(session_factory.kw["bind"]).get_table_names()


@pytest.mark.parametrize("payload", SQLI_PAYLOADS)
def test_login_sqli_in_password_returns_401(client, data, session_factory, payload):
    """Geçerli e-posta + SQLi parolası: giriş atlatılamaz, yanıt sıradan yanlış parola yanıtıdır."""
    before = _user_count(session_factory)
    response = client.post("/auth/login", json={"email": "mehmet@example.com", "password": payload})
    assert response.status_code == 401
    assert "access_token" not in response.json()
    _assert_no_leak(response)
    assert _user_count(session_factory) == before
