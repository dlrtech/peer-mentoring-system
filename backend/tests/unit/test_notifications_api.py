"""Bildirim API testleri (Faz 4, docs/api-contract.md §16). Sorumlu: Yusuf.

Gerçek PostgreSQL gerekmez: get_db bağımlılığı bellek içi SQLite ile değiştirilir.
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
from app.models import Course, MentorCourse, MentorProfile, Notification, User
from app.models.mentor_availability_slot import MentorAvailabilitySlot
from app.security.token import create_access_token

BASE = datetime(2026, 12, 1, 9, 0, tzinfo=timezone.utc)


@pytest.fixture(autouse=True)
def token_settings(monkeypatch):
    monkeypatch.setenv("SECRET_KEY", "test-secret-key-test-secret-key-0123456789")
    monkeypatch.setenv("ALGORITHM", "HS256")
    monkeypatch.setenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30")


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


@pytest.fixture()
def users(session_factory):
    db = session_factory()
    ayse = User(full_name="Ayşe Yılmaz", email="ayse@example.com", password_hash="x", is_verified=True)
    mehmet = User(full_name="Mehmet Kaya", email="mehmet@example.com", password_hash="x", is_verified=True)
    can = User(full_name="Can", email="can@example.com", password_hash="x", is_verified=False)
    db.add_all([ayse, mehmet, can])
    db.commit()
    ids = {"ayse": ayse.id, "mehmet": mehmet.id, "can": can.id}
    db.close()
    return ids


def add(session_factory, recipient, actor, minutes, read=False, kind="appointment_approved"):
    db = session_factory()
    item = Notification(
        recipient_user_id=recipient,
        actor_user_id=actor,
        notification_type=kind,
        message=f"bildirim {minutes}",
        created_at=BASE + timedelta(minutes=minutes),
        read_at=BASE if read else None,
    )
    db.add(item)
    db.commit()
    notification_id = item.id
    db.close()
    return notification_id


def h(user_id):
    return {"Authorization": f"Bearer {create_access_token(user_id)}"}


def read_at(session_factory, notification_id):
    db = session_factory()
    value = db.get(Notification, notification_id).read_at
    db.close()
    return value


# --- Yetki -------------------------------------------------------------------------


@pytest.mark.parametrize("method, path", [
    ("get", "/notifications"),
    ("get", "/notifications/unread-count"),
    ("patch", "/notifications/read-all"),
    ("patch", "/notifications/1/read"),
])
def test_requires_token_and_verified_account(client, users, method, path):
    assert getattr(client, method)(path).status_code == 401
    assert getattr(client, method)(path, headers=h(users["can"])).status_code == 403


# --- Listeleme ---------------------------------------------------------------------


def test_list_returns_own_notifications_newest_first(client, session_factory, users):
    old = add(session_factory, users["mehmet"], users["ayse"], 1)
    new = add(session_factory, users["mehmet"], users["ayse"], 5, read=True)
    add(session_factory, users["ayse"], users["mehmet"], 3)  # başkasının

    body = client.get("/notifications", headers=h(users["mehmet"])).json()

    assert [i["id"] for i in body["items"]] == [new, old]
    assert body == {**body, "limit": 20, "offset": 0, "has_more": False}
    first = body["items"][0]
    assert set(first) == {"id", "type", "message", "actor", "appointment_id", "is_read", "created_at"}
    assert first["actor"] == {"id": users["ayse"], "full_name": "Ayşe Yılmaz"}
    assert first["is_read"] is True
    assert first["created_at"].endswith("Z")


def test_same_created_at_is_ordered_by_id_desc(client, session_factory, users):
    first = add(session_factory, users["mehmet"], users["ayse"], 1)
    second = add(session_factory, users["mehmet"], users["ayse"], 1)
    body = client.get("/notifications", headers=h(users["mehmet"])).json()
    assert [i["id"] for i in body["items"]] == [second, first]


def test_pagination_with_has_more(client, session_factory, users):
    ids = [add(session_factory, users["mehmet"], users["ayse"], m) for m in range(5)]
    newest_first = list(reversed(ids))

    page1 = client.get("/notifications", params={"limit": 2}, headers=h(users["mehmet"])).json()
    page3 = client.get("/notifications", params={"limit": 2, "offset": 4}, headers=h(users["mehmet"])).json()

    assert [i["id"] for i in page1["items"]] == newest_first[:2]
    assert page1["has_more"] is True
    assert [i["id"] for i in page3["items"]] == newest_first[4:]
    assert page3["has_more"] is False


def test_actor_can_be_null(client, session_factory, users):
    add(session_factory, users["mehmet"], None, 1)
    item = client.get("/notifications", headers=h(users["mehmet"])).json()["items"][0]
    assert item["actor"] is None


@pytest.mark.parametrize("params", [{"limit": 0}, {"limit": 51}, {"offset": -1}])
def test_invalid_pagination_returns_422(client, users, params):
    assert client.get("/notifications", params=params, headers=h(users["mehmet"])).status_code == 422


def test_empty_list(client, users):
    body = client.get("/notifications", headers=h(users["mehmet"])).json()
    assert body["items"] == [] and body["has_more"] is False


# --- Okunmamış sayısı ve okundu işaretleme ------------------------------------------


def test_unread_count_counts_only_own_unread(client, session_factory, users):
    add(session_factory, users["mehmet"], users["ayse"], 1)
    add(session_factory, users["mehmet"], users["ayse"], 2)
    add(session_factory, users["mehmet"], users["ayse"], 3, read=True)
    add(session_factory, users["ayse"], users["mehmet"], 4)
    response = client.get("/notifications/unread-count", headers=h(users["mehmet"]))
    assert response.json() == {"unread_count": 2}


def test_mark_read_is_idempotent(client, session_factory, users):
    notification_id = add(session_factory, users["mehmet"], users["ayse"], 1)

    first = client.patch(f"/notifications/{notification_id}/read", headers=h(users["mehmet"]))
    assert first.status_code == 200
    assert first.json()["is_read"] is True
    stamped = read_at(session_factory, notification_id)

    second = client.patch(f"/notifications/{notification_id}/read", headers=h(users["mehmet"]))
    assert second.status_code == 200
    assert read_at(session_factory, notification_id) == stamped


def test_cannot_read_others_notification_404(client, session_factory, users):
    others = add(session_factory, users["ayse"], users["mehmet"], 1)
    assert client.patch(f"/notifications/{others}/read", headers=h(users["mehmet"])).status_code == 404
    assert client.patch("/notifications/9999/read", headers=h(users["mehmet"])).status_code == 404
    assert read_at(session_factory, others) is None


def test_read_all_marks_only_own_unread(client, session_factory, users):
    add(session_factory, users["mehmet"], users["ayse"], 1)
    add(session_factory, users["mehmet"], users["ayse"], 2)
    add(session_factory, users["mehmet"], users["ayse"], 3, read=True)
    others = add(session_factory, users["ayse"], users["mehmet"], 4)

    assert client.patch("/notifications/read-all", headers=h(users["mehmet"])).json() == {"updated": 2}
    assert client.patch("/notifications/read-all", headers=h(users["mehmet"])).json() == {"updated": 0}
    assert client.get("/notifications/unread-count", headers=h(users["mehmet"])).json() == {"unread_count": 0}
    assert read_at(session_factory, others) is None


# --- Randevu motoruyla uçtan uca --------------------------------------------------


def test_appointment_request_appears_in_mentor_notifications(client, session_factory, users):
    db = session_factory()
    course = Course(code="MAT101", name="Matematik I")
    db.add(course)
    db.flush()
    profile = MentorProfile(user_id=users["ayse"], bio="Matematik", department="YM")
    db.add(profile)
    db.flush()
    db.add(MentorCourse(mentor_id=profile.id, course_id=course.id))
    start = datetime.now(timezone.utc) + timedelta(days=1)
    slot = MentorAvailabilitySlot(mentor_user_id=users["ayse"], starts_at=start, ends_at=start + timedelta(hours=1))
    db.add(slot)
    db.commit()
    slot_id, course_id = slot.id, course.id
    db.close()

    created = client.post("/appointments", json={"slot_id": slot_id, "course_id": course_id}, headers=h(users["mehmet"]))
    assert created.status_code == 201

    items = client.get("/notifications", headers=h(users["ayse"])).json()["items"]
    assert len(items) == 1
    assert items[0]["type"] == "appointment_requested"
    assert items[0]["appointment_id"] == created.json()["id"]
    assert items[0]["actor"]["full_name"] == "Mehmet Kaya"
    assert client.get("/notifications/unread-count", headers=h(users["ayse"])).json() == {"unread_count": 1}
