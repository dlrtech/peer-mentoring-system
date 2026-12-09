import os
os.environ.setdefault("DATABASE_URL", "sqlite://")

from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

import app.models
from app.database import Base, get_db
from app.main import app
from app.models import User
from app.models.mentor import MentorProfile
from app.security.token import create_access_token


@pytest.fixture(autouse=True)
def token_settings(monkeypatch):
    monkeypatch.setenv("SECRET_KEY", "test-secret-key-test-secret-key-0123456789")
    monkeypatch.setenv("ALGORITHM", "HS256")
    monkeypatch.setenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30")


@pytest.fixture
def session_factory():
    engine = create_engine(
        "sqlite://",
        connect_args={"check_same_thread": False},
        poolclass=StaticPool,
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    yield factory
    engine.dispose()


@pytest.fixture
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


def create_mentor(session_factory, email):
    db = session_factory()
    try:
        user = User(
            full_name="Test Mentor",
            email=email,
            password_hash="hashed-password",
            is_verified=True,
        )
        db.add(user)
        db.commit()
        db.refresh(user)

        profile = MentorProfile(
            user_id=user.id,
            bio="Test mentor profile",
            department="Computer Engineering",
        )
        db.add(profile)
        db.commit()

        token = create_access_token(user.id)
        return {
            "user_id": user.id,
            "headers": {"Authorization": f"Bearer {token}"},
        }
    finally:
        db.close()


@pytest.fixture
def mentor_context(session_factory):
    return create_mentor(session_factory, "mentor@test.edu.tr")


@pytest.fixture
def second_mentor_context(session_factory):
    return create_mentor(session_factory, "mentor2@test.edu.tr")


@pytest.fixture
def user_without_mentor_profile(session_factory):
    db = session_factory()
    try:
        user = User(
            full_name="普通 User",
            email="user@test.edu.tr",
            password_hash="hashed-password",
            is_verified=True,
        )
        db.add(user)
        db.commit()
        db.refresh(user)
        token = create_access_token(user.id)
        return {"Authorization": f"Bearer {token}"}
    finally:
        db.close()


def future_slot_payload(days=2):
    starts_at = datetime.now(timezone.utc) + timedelta(days=days)
    ends_at = starts_at + timedelta(hours=1)
    return {
        "starts_at": starts_at.isoformat(),
        "ends_at": ends_at.isoformat(),
    }


def test_availability_endpoints_require_auth(client):
    responses = [
        client.get("/availability-slots"),
        client.post("/availability-slots", json=future_slot_payload()),
        client.patch(
            "/availability-slots/1",
            json=future_slot_payload(),
        ),
        client.patch("/availability-slots/1/deactivate"),
    ]
    assert all(response.status_code in (401, 403) for response in responses)


def test_user_without_mentor_profile_cannot_list_slots(
    client, user_without_mentor_profile
):
    response = client.get(
        "/availability-slots",
        headers=user_without_mentor_profile,
    )
    assert response.status_code == 404


def test_create_and_list_availability_slot(client, mentor_context):
    headers = mentor_context["headers"]

    create_response = client.post(
        "/availability-slots",
        json=future_slot_payload(),
        headers=headers,
    )
    assert create_response.status_code == 201

    created = create_response.json()
    assert created["mentor_user_id"] == mentor_context["user_id"]
    assert created["is_active"] is True
    assert "id" in created

    list_response = client.get("/availability-slots", headers=headers)
    assert list_response.status_code == 200
    assert len(list_response.json()) == 1
    assert list_response.json()[0]["id"] == created["id"]


def test_update_availability_slot(client, mentor_context):
    headers = mentor_context["headers"]

    created = client.post(
        "/availability-slots",
        json=future_slot_payload(days=3),
        headers=headers,
    )
    assert created.status_code == 201
    slot_id = created.json()["id"]

    new_start = datetime.now(timezone.utc) + timedelta(days=5)
    new_end = new_start + timedelta(hours=2)

    response = client.patch(
        f"/availability-slots/{slot_id}",
        json={
            "starts_at": new_start.isoformat(),
            "ends_at": new_end.isoformat(),
        },
        headers=headers,
    )
    assert response.status_code == 200
    assert response.json()["id"] == slot_id


def test_deactivate_availability_slot(client, mentor_context):
    headers = mentor_context["headers"]

    created = client.post(
        "/availability-slots",
        json=future_slot_payload(days=4),
        headers=headers,
    )
    assert created.status_code == 201
    slot_id = created.json()["id"]

    response = client.patch(
        f"/availability-slots/{slot_id}/deactivate",
        headers=headers,
    )
    assert response.status_code == 200
    assert response.json()["is_active"] is False


def test_mentor_cannot_access_another_mentors_slot(
    client, mentor_context, second_mentor_context
):
    created = client.post(
        "/availability-slots",
        json=future_slot_payload(days=6),
        headers=second_mentor_context["headers"],
    )
    assert created.status_code == 201
    slot_id = created.json()["id"]

    response = client.patch(
        f"/availability-slots/{slot_id}",
        json={"starts_at": (
            datetime.now(timezone.utc) + timedelta(days=7)
        ).isoformat()},
        headers=mentor_context["headers"],
    )
    assert response.status_code == 404


def test_create_slot_without_timezone_returns_422(client, mentor_context):
    starts_at = datetime.now(timezone.utc) + timedelta(days=2)
    ends_at = starts_at + timedelta(hours=1)

    response = client.post(
        "/availability-slots",
        json={
            "starts_at": starts_at.replace(tzinfo=None).isoformat(),
            "ends_at": ends_at.replace(tzinfo=None).isoformat(),
        },
        headers=mentor_context["headers"],
    )
    assert response.status_code == 422


def test_create_overlapping_slot_returns_409(client, mentor_context):
    headers = mentor_context["headers"]

    first = future_slot_payload(days=8)
    response = client.post(
        "/availability-slots",
        json=first,
        headers=headers,
    )
    assert response.status_code == 201

    overlap_start = (
    datetime.fromisoformat(first["starts_at"])
    + timedelta(minutes=30)
)
    overlap_end = overlap_start + timedelta(hours=1)

    second_response = client.post(
        "/availability-slots",
        json={
            "starts_at": overlap_start.isoformat(),
            "ends_at": overlap_end.isoformat(),
        },
        headers=headers,
    )
    assert second_response.status_code == 409


def test_list_availability_slots_includes_inactive_when_requested(
    client, mentor_context
):
    headers = mentor_context["headers"]

    created = client.post(
        "/availability-slots",
        json=future_slot_payload(days=9),
        headers=headers,
    )
    assert created.status_code == 201

    slot_id = created.json()["id"]

    deactivate_response = client.patch(
        f"/availability-slots/{slot_id}/deactivate",
        headers=headers,
    )
    assert deactivate_response.status_code == 200

    default_response = client.get(
        "/availability-slots",
        headers=headers,
    )
    assert default_response.status_code == 200
    assert default_response.json() == []

    all_response = client.get(
        "/availability-slots?include_inactive=true",
        headers=headers,
    )
    assert all_response.status_code == 200
    assert len(all_response.json()) == 1
    assert all_response.json()[0]["is_active"] is False


def test_deactivate_availability_slot_is_idempotent(
    client, mentor_context
):
    headers = mentor_context["headers"]

    created = client.post(
        "/availability-slots",
        json=future_slot_payload(days=10),
        headers=headers,
    )
    assert created.status_code == 201

    slot_id = created.json()["id"]

    first_response = client.patch(
        f"/availability-slots/{slot_id}/deactivate",
        headers=headers,
    )
    assert first_response.status_code == 200

    second_response = client.patch(
        f"/availability-slots/{slot_id}/deactivate",
        headers=headers,
    )
    assert second_response.status_code == 200
    assert second_response.json()["is_active"] is False


def test_mentor_cannot_deactivate_another_mentors_slot(
    client, mentor_context, second_mentor_context
):
    created = client.post(
        "/availability-slots",
        json=future_slot_payload(days=11),
        headers=mentor_context["headers"],
    )
    assert created.status_code == 201

    slot_id = created.json()["id"]

    response = client.patch(
        f"/availability-slots/{slot_id}/deactivate",
        headers=second_mentor_context["headers"],
    )

    assert response.status_code == 404


def test_update_availability_slot_with_invalid_time_range_returns_422(
    client, mentor_context
):
    headers = mentor_context["headers"]

    created = client.post(
        "/availability-slots",
        json=future_slot_payload(days=12),
        headers=headers,
    )
    assert created.status_code == 201

    slot_id = created.json()["id"]
    starts_at = datetime.fromisoformat(created.json()["starts_at"])

    response = client.patch(
        f"/availability-slots/{slot_id}",
        json={
            "starts_at": starts_at.isoformat(),
            "ends_at": starts_at.isoformat(),
        },
        headers=headers,
    )

    assert response.status_code == 422