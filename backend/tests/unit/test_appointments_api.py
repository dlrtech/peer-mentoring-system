"""Randevu motoru testleri (Faz 4, docs/api-contract.md §18). Sorumlu: Yusuf.

Gerçek PostgreSQL gerekmez: get_db bağımlılığı bellek içi SQLite ile değiştirilir.
Slotlar ve randevular zaman kurallarını denemek için doğrudan veritabanına yazılır.
PostgreSQL'e özgü kısıtlar (exclusion constraint, FOR UPDATE) burada denenmez.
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
from app.models import Appointment, Course, MentorCourse, MentorProfile, Notification, User
from app.models.mentor_availability_slot import MentorAvailabilitySlot
from app.security.token import create_access_token
from app.services.notification import add_notification

NOW = datetime.now(timezone.utc).replace(microsecond=0)
TOMORROW_10 = (NOW + timedelta(days=1)).replace(hour=10, minute=0, second=0)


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
def world(session_factory):
    """Ayşe ve Zeynep mentör (MAT101), Mehmet öğrenci, Can doğrulanmamış.
    Ayşe'nin yarın 10-11 ve 11-12 slotları, Zeynep'in yarın 10:30-11:30 slotu var."""
    db = session_factory()
    mat = Course(code="MAT101", name="Matematik I")
    fiz = Course(code="FIZ101", name="Fizik I")
    ayse = User(full_name="Ayşe Yılmaz", email="ayse@example.com", password_hash="x", is_verified=True)
    zeynep = User(full_name="Zeynep Ak", email="zeynep@example.com", password_hash="x", is_verified=True)
    mehmet = User(full_name="Mehmet Kaya", email="mehmet@example.com", password_hash="x", is_verified=True)
    can = User(full_name="Can Doğrulanmamış", email="can@example.com", password_hash="x", is_verified=False)
    db.add_all([mat, fiz, ayse, zeynep, mehmet, can])
    db.flush()

    ayse_profile = MentorProfile(user_id=ayse.id, bio="Matematik", department="YM")
    zeynep_profile = MentorProfile(user_id=zeynep.id, bio="Matematik", department="YM")
    db.add_all([ayse_profile, zeynep_profile])
    db.flush()
    db.add_all([
        MentorCourse(mentor_id=ayse_profile.id, course_id=mat.id),
        MentorCourse(mentor_id=zeynep_profile.id, course_id=mat.id),
    ])

    ayse_10 = slot(db, ayse.id, TOMORROW_10, 60)
    ayse_11 = slot(db, ayse.id, TOMORROW_10 + timedelta(hours=1), 60)
    zeynep_1030 = slot(db, zeynep.id, TOMORROW_10 + timedelta(minutes=30), 60)
    db.commit()

    ids = {
        "mat": mat.id, "fiz": fiz.id,
        "ayse": ayse.id, "zeynep": zeynep.id, "mehmet": mehmet.id, "can": can.id,
        "ayse_profile": ayse_profile.id, "zeynep_profile": zeynep_profile.id,
        "ayse_10": ayse_10.id, "ayse_11": ayse_11.id, "zeynep_1030": zeynep_1030.id,
    }
    db.close()
    return ids


def slot(db, mentor_id, starts_at, minutes, active=True):
    item = MentorAvailabilitySlot(
        mentor_user_id=mentor_id,
        starts_at=starts_at,
        ends_at=starts_at + timedelta(minutes=minutes),
        is_active=active,
    )
    db.add(item)
    db.flush()
    return item


def add_slot(session_factory, mentor_id, starts_at, minutes=60, active=True):
    db = session_factory()
    item = slot(db, mentor_id, starts_at, minutes, active)
    db.commit()
    slot_id = item.id
    db.close()
    return slot_id


def add_appointment(session_factory, slot_id, mentee_id, course_id, status_="approved"):
    db = session_factory()
    item = Appointment(slot_id=slot_id, mentee_user_id=mentee_id, course_id=course_id, status=status_)
    db.add(item)
    db.commit()
    appointment_id = item.id
    db.close()
    return appointment_id


def h(user_id):
    return {"Authorization": f"Bearer {create_access_token(user_id)}"}


def request(client, user_id, slot_id, course_id, note=None):
    body = {"slot_id": slot_id, "course_id": course_id}
    if note is not None:
        body["request_note"] = note
    return client.post("/appointments", json=body, headers=h(user_id))


def act(client, user_id, appointment_id, action):
    return client.patch(f"/appointments/{appointment_id}/{action}", headers=h(user_id))


def notifications(session_factory, recipient_id):
    db = session_factory()
    rows = db.scalars(
        select(Notification).where(Notification.recipient_user_id == recipient_id).order_by(Notification.id)
    ).all()
    result = [(n.notification_type, n.actor_user_id, n.appointment_id, n.message) for n in rows]
    db.close()
    return result


# --- Boş slotlar -----------------------------------------------------------------


def test_available_slots_lists_free_future_active_slots(client, session_factory, world):
    add_slot(session_factory, world["ayse"], NOW - timedelta(hours=2))            # geçmiş
    add_slot(session_factory, world["ayse"], TOMORROW_10 + timedelta(hours=3), active=False)  # pasif
    add_appointment(session_factory, world["ayse_11"], world["mehmet"], world["mat"], "pending")  # dolu

    response = client.get(f"/mentors/{world['ayse_profile']}/available-slots", headers=h(world["mehmet"]))

    assert response.status_code == 200
    assert [s["id"] for s in response.json()] == [world["ayse_10"]]
    assert response.json()[0]["starts_at"].endswith("Z")


def test_available_slots_reopens_after_rejection(client, session_factory, world):
    add_appointment(session_factory, world["ayse_11"], world["mehmet"], world["mat"], "rejected")
    response = client.get(f"/mentors/{world['ayse_profile']}/available-slots", headers=h(world["mehmet"]))
    assert [s["id"] for s in response.json()] == [world["ayse_10"], world["ayse_11"]]


def test_available_slots_time_range_filter(client, world):
    params = {
        "available_from": (TOMORROW_10 + timedelta(minutes=30)).isoformat(),
        "available_to": (TOMORROW_10 + timedelta(hours=3)).isoformat(),
    }
    response = client.get(f"/mentors/{world['ayse_profile']}/available-slots", params=params, headers=h(world["mehmet"]))
    assert [s["id"] for s in response.json()] == [world["ayse_11"]]


@pytest.mark.parametrize("params", [
    {"available_from": "2030-01-10T09:00:00+03:00"},                                   # yalnız biri
    {"available_from": "2030-01-10T09:00:00", "available_to": "2030-01-10T18:00:00"},   # saat dilimi yok
    {"available_from": "2030-01-10T18:00:00Z", "available_to": "2030-01-10T09:00:00Z"}, # ters aralık
])
def test_available_slots_invalid_range_returns_422(client, world, params):
    response = client.get(f"/mentors/{world['ayse_profile']}/available-slots", params=params, headers=h(world["mehmet"]))
    assert response.status_code == 422


def test_available_slots_unknown_mentor_returns_404(client, world):
    assert client.get("/mentors/9999/available-slots", headers=h(world["mehmet"])).status_code == 404


# --- Talep -------------------------------------------------------------------------


def test_request_creates_pending_and_notifies_mentor(client, session_factory, world):
    response = request(client, world["mehmet"], world["ayse_10"], world["mat"], "  Türev konusu  ")

    assert response.status_code == 201
    body = response.json()
    assert body["status"] == "pending"
    assert body["request_note"] == "Türev konusu"
    assert body["my_role"] == "mentee"
    assert body["allowed_actions"] == ["cancel"]
    assert body["mentor"] == {
        "id": world["ayse"], "full_name": "Ayşe Yılmaz", "mentor_id": world["ayse_profile"],
    }
    assert body["mentee"] == {"id": world["mehmet"], "full_name": "Mehmet Kaya"}
    assert body["course"]["code"] == "MAT101"
    assert notifications(session_factory, world["ayse"]) == [
        ("appointment_requested", world["mehmet"], body["id"], "Mehmet Kaya size randevu talebi gönderdi.")
    ]
    assert notifications(session_factory, world["mehmet"]) == []


def test_request_requires_auth_and_verification(client, world):
    assert client.post("/appointments", json={"slot_id": world["ayse_10"], "course_id": world["mat"]}).status_code == 401
    assert request(client, world["can"], world["ayse_10"], world["mat"]).status_code == 403


def test_request_unknown_or_inactive_slot_returns_404(client, session_factory, world):
    inactive = add_slot(session_factory, world["ayse"], TOMORROW_10 + timedelta(hours=5), active=False)
    assert request(client, world["mehmet"], 9999, world["mat"]).status_code == 404
    assert request(client, world["mehmet"], inactive, world["mat"]).status_code == 404


def test_cannot_request_own_slot(client, world):
    response = request(client, world["ayse"], world["ayse_10"], world["mat"])
    assert response.status_code == 409
    assert "Kendi" in response.json()["detail"]


def test_cannot_request_past_slot(client, session_factory, world):
    past = add_slot(session_factory, world["ayse"], NOW - timedelta(hours=3))
    assert request(client, world["mehmet"], past, world["mat"]).status_code == 409


def test_course_must_be_taught_by_mentor(client, world):
    response = request(client, world["mehmet"], world["ayse_10"], world["fiz"])
    assert response.status_code == 409
    assert "ders" in response.json()["detail"]


def test_slot_taken_then_reusable_after_rejection(client, world):
    first = request(client, world["mehmet"], world["ayse_10"], world["mat"]).json()
    assert request(client, world["zeynep"], world["ayse_10"], world["mat"]).status_code == 409

    assert act(client, world["ayse"], first["id"], "reject").status_code == 200
    assert request(client, world["zeynep"], world["ayse_10"], world["mat"]).status_code == 201


def test_completed_slot_cannot_be_requested_again(client, session_factory, world):
    add_appointment(session_factory, world["ayse_10"], world["mehmet"], world["mat"], "completed")
    assert request(client, world["zeynep"], world["ayse_10"], world["mat"]).status_code == 409


def test_mentee_cannot_hold_overlapping_active_appointments(client, world):
    # Ayşe 10:00-11:00 ve Zeynep 10:30-11:30 çakışıyor.
    assert request(client, world["mehmet"], world["ayse_10"], world["mat"]).status_code == 201
    response = request(client, world["mehmet"], world["zeynep_1030"], world["mat"])
    assert response.status_code == 409
    assert "aktif randevunuz" in response.json()["detail"]


def test_back_to_back_appointments_are_allowed(client, world):
    assert request(client, world["mehmet"], world["ayse_10"], world["mat"]).status_code == 201
    assert request(client, world["mehmet"], world["ayse_11"], world["mat"]).status_code == 201


def test_conflict_check_covers_both_roles(client, world):
    # Ayşe öğrenci olarak Zeynep'ten 10:30 randevusu alır; artık kendi 10:00 slotu
    # ve 11:00 slotu (10:30-11:30 ile çakışan) için talep kabul edilmez.
    assert request(client, world["ayse"], world["zeynep_1030"], world["mat"]).status_code == 201
    response = request(client, world["mehmet"], world["ayse_10"], world["mat"])
    assert response.status_code == 409
    assert "Mentörün" in response.json()["detail"]


def test_request_note_too_long_returns_422(client, world):
    assert request(client, world["mehmet"], world["ayse_10"], world["mat"], "x" * 501).status_code == 422


# --- Okuma -------------------------------------------------------------------------


def test_get_appointment_parties_only(client, world):
    created = request(client, world["mehmet"], world["ayse_10"], world["mat"]).json()

    mentor_view = client.get(f"/appointments/{created['id']}", headers=h(world["ayse"]))
    assert mentor_view.status_code == 200
    assert mentor_view.json()["my_role"] == "mentor"
    assert mentor_view.json()["allowed_actions"] == ["approve", "reject"]

    assert client.get(f"/appointments/{created['id']}", headers=h(world["zeynep"])).status_code == 404
    assert client.get("/appointments/9999", headers=h(world["ayse"])).status_code == 404


def test_list_filters_by_role_and_status_with_pagination(client, world):
    a = request(client, world["mehmet"], world["ayse_10"], world["mat"]).json()
    b = request(client, world["mehmet"], world["ayse_11"], world["mat"]).json()
    act(client, world["ayse"], a["id"], "approve")

    mine = client.get("/appointments", headers=h(world["mehmet"])).json()
    assert [i["id"] for i in mine["items"]] == [a["id"], b["id"]]
    assert mine["has_more"] is False

    as_mentor = client.get("/appointments", params={"role": "mentor"}, headers=h(world["mehmet"])).json()
    assert as_mentor["items"] == []

    approved = client.get("/appointments", params={"status": "approved"}, headers=h(world["ayse"])).json()
    assert [i["id"] for i in approved["items"]] == [a["id"]]

    page = client.get("/appointments", params={"limit": 1}, headers=h(world["mehmet"])).json()
    assert [i["id"] for i in page["items"]] == [a["id"]]
    assert page["has_more"] is True


def test_list_invalid_status_returns_422(client, world):
    assert client.get("/appointments", params={"status": "pending,beklemede"}, headers=h(world["mehmet"])).status_code == 422


# --- Tarih filtresi (starts_from, ends_after; #50 ana sayfa özeti) ------------


def ids(client, user_id, **params):
    response = client.get("/appointments", params=params, headers=h(user_id))
    assert response.status_code == 200
    return [item["id"] for item in response.json()["items"]]


def test_starts_from_hides_appointments_that_started_earlier(client, session_factory, world):
    past_slot = add_slot(session_factory, world["ayse"], NOW - timedelta(days=1))
    past = add_appointment(session_factory, past_slot, world["mehmet"], world["mat"], "approved")
    a = request(client, world["mehmet"], world["ayse_10"], world["mat"]).json()["id"]
    b = request(client, world["mehmet"], world["ayse_11"], world["mat"]).json()["id"]

    assert ids(client, world["mehmet"]) == [past, a, b]
    assert ids(client, world["mehmet"], starts_from=NOW.isoformat()) == [a, b]
    # Sınır dahil: tam başlangıç anı listelenir.
    assert ids(client, world["mehmet"], starts_from=TOMORROW_10.isoformat()) == [a, b]
    assert ids(client, world["mehmet"], starts_from=(TOMORROW_10 + timedelta(seconds=1)).isoformat()) == [b]


def test_starts_from_accepts_other_timezones(client, world):
    a = request(client, world["mehmet"], world["ayse_10"], world["mat"]).json()["id"]
    istanbul = timezone(timedelta(hours=3))

    # Aynı an, +03:00 ile yazılmış: 10:00Z == 13:00+03:00.
    assert ids(client, world["mehmet"], starts_from=TOMORROW_10.astimezone(istanbul).isoformat()) == [a]
    assert ids(client, world["mehmet"], starts_from=(TOMORROW_10 + timedelta(minutes=1)).astimezone(istanbul).isoformat()) == []


def test_starts_from_combines_with_role_status_and_pagination(client, session_factory, world):
    past_slot = add_slot(session_factory, world["ayse"], NOW - timedelta(days=1))
    add_appointment(session_factory, past_slot, world["mehmet"], world["mat"], "pending")
    a = request(client, world["mehmet"], world["ayse_10"], world["mat"]).json()["id"]
    b = request(client, world["mehmet"], world["ayse_11"], world["mat"]).json()["id"]
    act(client, world["ayse"], a, "approve")
    since = NOW.isoformat()

    # Ana sayfadaki üç özetin sorguları.
    assert ids(client, world["mehmet"], role="mentee", status="approved", starts_from=since) == [a]
    assert ids(client, world["mehmet"], role="mentee", status="pending", starts_from=since) == [b]
    assert ids(client, world["ayse"], role="mentor", status="pending", starts_from=since) == [b]

    page = client.get("/appointments", params={"starts_from": since, "limit": 1}, headers=h(world["mehmet"])).json()
    assert [i["id"] for i in page["items"]] == [a]
    assert page["has_more"] is True


@pytest.mark.parametrize("param", ["starts_from", "ends_after"])
@pytest.mark.parametrize("value", ["2026-12-13T10:00:00", "dun", "2026-13-40T10:00:00Z"])
def test_date_filters_require_valid_timezone_aware_datetime(client, world, param, value):
    response = client.get("/appointments", params={param: value}, headers=h(world["mehmet"]))

    assert response.status_code == 422
    if value == "2026-12-13T10:00:00":
        assert response.json()["detail"] == "Tarihler saat dilimi bilgisi içermelidir."


def test_ends_after_includes_ongoing_appointment(client, session_factory, world):
    ongoing_slot = add_slot(session_factory, world["ayse"], NOW - timedelta(minutes=30))  # 30 dk önce başladı, 30 dk sonra biter
    ongoing = add_appointment(session_factory, ongoing_slot, world["mehmet"], world["mat"], "approved")
    ended_slot = add_slot(session_factory, world["ayse"], NOW - timedelta(hours=2))
    add_appointment(session_factory, ended_slot, world["mehmet"], world["mat"], "approved")
    upcoming = request(client, world["mehmet"], world["ayse_10"], world["mat"]).json()["id"]
    since = NOW.isoformat()

    # starts_from devam edeni göstermez; ends_after gösterir, bitmişi göstermez.
    assert ids(client, world["mehmet"], starts_from=since) == [upcoming]
    assert ids(client, world["mehmet"], ends_after=since) == [ongoing, upcoming]
    # Ana sayfadaki "sıradaki randevu": onaylı ve bitmemiş ilk randevu.
    first = client.get(
        "/appointments",
        params={"status": "approved", "ends_after": since, "limit": 1},
        headers=h(world["mehmet"]),
    ).json()["items"]
    assert [item["id"] for item in first] == [ongoing]


def test_ends_after_boundary_is_exclusive(client, session_factory, world):
    slot_id = add_slot(session_factory, world["ayse"], NOW - timedelta(hours=1))  # tam NOW'da bitiyor
    appointment = add_appointment(session_factory, slot_id, world["mehmet"], world["mat"], "approved")

    assert ids(client, world["mehmet"], ends_after=NOW.isoformat()) == []
    assert ids(client, world["mehmet"], ends_after=(NOW - timedelta(seconds=1)).isoformat()) == [appointment]


# --- Durum geçişleri -----------------------------------------------------------


def test_mentor_approves_and_mentee_is_notified(client, session_factory, world):
    created = request(client, world["mehmet"], world["ayse_10"], world["mat"]).json()
    response = act(client, world["ayse"], created["id"], "approve")

    assert response.status_code == 200
    assert response.json()["status"] == "approved"
    assert response.json()["responded_at"] is not None
    assert response.json()["allowed_actions"] == ["cancel", "message"]
    assert notifications(session_factory, world["mehmet"])[-1][:3] == ("appointment_approved", world["ayse"], created["id"])


def test_mentee_cannot_approve_or_reject_or_complete(client, world):
    created = request(client, world["mehmet"], world["ayse_10"], world["mat"]).json()
    for action in ("approve", "reject", "complete"):
        assert act(client, world["mehmet"], created["id"], action).status_code == 403


def test_non_party_gets_404(client, world):
    created = request(client, world["mehmet"], world["ayse_10"], world["mat"]).json()
    assert act(client, world["zeynep"], created["id"], "cancel").status_code == 404


def test_invalid_transition_returns_409(client, world):
    created = request(client, world["mehmet"], world["ayse_10"], world["mat"]).json()
    act(client, world["ayse"], created["id"], "reject")
    assert act(client, world["ayse"], created["id"], "approve").status_code == 409
    assert act(client, world["mehmet"], created["id"], "cancel").status_code == 409


def test_cannot_approve_after_start(client, session_factory, world):
    started = add_slot(session_factory, world["ayse"], NOW - timedelta(minutes=10))
    appointment = add_appointment(session_factory, started, world["mehmet"], world["mat"], "pending")
    assert act(client, world["ayse"], appointment, "approve").status_code == 409
    # Öğrenci bekleyen talebini başlangıçtan sonra da geri çekebilir.
    assert act(client, world["mehmet"], appointment, "cancel").status_code == 200


def test_mentee_cancels_pending_and_mentor_is_notified(client, session_factory, world):
    created = request(client, world["mehmet"], world["ayse_10"], world["mat"]).json()
    response = act(client, world["mehmet"], created["id"], "cancel")

    assert response.status_code == 200
    assert response.json()["status"] == "cancelled"
    assert response.json()["cancelled_by_user_id"] == world["mehmet"]
    assert notifications(session_factory, world["ayse"])[-1][0] == "appointment_cancelled"


def test_mentor_cannot_cancel_pending(client, world):
    created = request(client, world["mehmet"], world["ayse_10"], world["mat"]).json()
    assert act(client, world["ayse"], created["id"], "cancel").status_code == 403


def test_either_party_cancels_approved_before_start(client, session_factory, world):
    created = request(client, world["mehmet"], world["ayse_10"], world["mat"]).json()
    act(client, world["ayse"], created["id"], "approve")
    response = act(client, world["ayse"], created["id"], "cancel")
    assert response.status_code == 200
    assert notifications(session_factory, world["mehmet"])[-1][0] == "appointment_cancelled"


def test_cannot_cancel_approved_after_start(client, session_factory, world):
    started = add_slot(session_factory, world["ayse"], NOW - timedelta(minutes=10))
    appointment = add_appointment(session_factory, started, world["mehmet"], world["mat"], "approved")
    assert act(client, world["mehmet"], appointment, "cancel").status_code == 409


def test_complete_only_after_end_by_mentor(client, session_factory, world):
    created = request(client, world["mehmet"], world["ayse_10"], world["mat"]).json()
    act(client, world["ayse"], created["id"], "approve")
    assert act(client, world["ayse"], created["id"], "complete").status_code == 409

    finished = add_slot(session_factory, world["ayse"], NOW - timedelta(hours=2))
    appointment = add_appointment(session_factory, finished, world["mehmet"], world["mat"], "approved")
    response = act(client, world["ayse"], appointment, "complete")
    assert response.status_code == 200
    assert response.json()["status"] == "completed"
    assert response.json()["allowed_actions"] == []
    assert notifications(session_factory, world["mehmet"])[-1][0] == "appointment_completed"


def test_failed_action_creates_no_notification(client, session_factory, world):
    created = request(client, world["mehmet"], world["ayse_10"], world["mat"]).json()
    before = notifications(session_factory, world["mehmet"])
    act(client, world["mehmet"], created["id"], "approve")  # 403
    assert notifications(session_factory, world["mehmet"]) == before


# --- Kalite raporu sırasında bulunan kapsam boşlukları ------------------------------


def test_slot_of_unverified_or_profileless_mentor_returns_404(client, session_factory, world):
    db = session_factory()
    unverified = User(full_name="Doğrulanmamış Mentör", email="u@example.com", password_hash="x", is_verified=False)
    no_profile = User(full_name="Profilsiz", email="p@example.com", password_hash="x", is_verified=True)
    db.add_all([unverified, no_profile])
    db.flush()
    db.add(MentorProfile(user_id=unverified.id, bio="x", department="YM"))
    db.commit()
    unverified_id, no_profile_id = unverified.id, no_profile.id
    db.close()

    for mentor_id in (unverified_id, no_profile_id):
        slot_id = add_slot(session_factory, mentor_id, TOMORROW_10 + timedelta(hours=5))
        assert request(client, world["mehmet"], slot_id, world["mat"]).status_code == 404


def test_list_role_filter_separates_mentor_and_mentee_appointments(client, session_factory, world):
    # Ayşe hem öğrenci (Zeynep'ten) hem mentör (Mehmet'e) olarak randevuya taraf.
    as_mentee = request(client, world["ayse"], world["zeynep_1030"], world["mat"]).json()
    later = add_slot(session_factory, world["ayse"], TOMORROW_10 + timedelta(hours=4))
    as_mentor = request(client, world["mehmet"], later, world["mat"]).json()

    def ids(role):
        body = client.get("/appointments", params={"role": role}, headers=h(world["ayse"])).json()
        return [i["id"] for i in body["items"]]

    assert ids("mentee") == [as_mentee["id"]]
    assert ids("mentor") == [as_mentor["id"]]
    assert ids("all") == [as_mentee["id"], as_mentor["id"]]


def test_transition_on_unknown_appointment_returns_404(client, world):
    for action in ("approve", "reject", "cancel", "complete"):
        assert act(client, world["ayse"], 9999, action).status_code == 404


def test_explicit_null_request_note_is_accepted(client, world):
    response = client.post(
        "/appointments",
        json={"slot_id": world["ayse_10"], "course_id": world["mat"], "request_note": None},
        headers=h(world["mehmet"]),
    )
    assert response.status_code == 201
    assert response.json()["request_note"] is None


def test_add_notification_skips_the_actor(session_factory, world):
    db = session_factory()
    actor = db.get(User, world["ayse"])
    add_notification(
        db,
        recipient_user_id=actor.id,
        actor=actor,
        notification_type="appointment_cancelled",
        message="kendine bildirim",
    )
    db.commit()
    db.close()
    assert notifications(session_factory, world["ayse"]) == []
