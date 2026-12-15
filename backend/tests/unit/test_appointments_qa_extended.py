"""Genişletilmiş randevu motoru QA sınır, güvenlik ve durum makinesi testleri (Faz 4).

Sorumlu: Hilal Zeynep Karaca (QA)
Kapsam: İptal sonrası slot yeniden kullanımı, çift talep çakışması, yetkisiz/doğrulanmamış erişim,
       XSS/SQLi not güvenliği, sayfalama sınırları ve allowed_actions durum geçişleri.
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


def _create_slot(db, mentor_id, starts_at, minutes=60, active=True):
    item = MentorAvailabilitySlot(
        mentor_user_id=mentor_id,
        starts_at=starts_at,
        ends_at=starts_at + timedelta(minutes=minutes),
        is_active=active,
    )
    db.add(item)
    db.flush()
    return item


@pytest.fixture()
def world(session_factory):
    """Ayşe mentör (MAT101), Mehmet ve Selin doğrulanmış öğrenci, Can doğrulanmamış kullanıcı."""
    db = session_factory()
    mat = Course(code="MAT101", name="Matematik I")
    ayse = User(full_name="Ayşe Yılmaz", email="ayse@example.com", password_hash="x", is_verified=True)
    mehmet = User(full_name="Mehmet Kaya", email="mehmet@example.com", password_hash="x", is_verified=True)
    selin = User(full_name="Selin Demir", email="selin@example.com", password_hash="x", is_verified=True)
    can = User(full_name="Can Doğrulanmamış", email="can@example.com", password_hash="x", is_verified=False)
    db.add_all([mat, ayse, mehmet, selin, can])
    db.flush()

    ayse_profile = MentorProfile(user_id=ayse.id, bio="Matematik", department="YM")
    db.add(ayse_profile)
    db.flush()
    db.add(MentorCourse(mentor_id=ayse_profile.id, course_id=mat.id))

    slot_10 = _create_slot(db, ayse.id, TOMORROW_10, 60)
    slot_11 = _create_slot(db, ayse.id, TOMORROW_10 + timedelta(hours=1), 60)
    db.commit()

    ids = {
        "mat": mat.id,
        "ayse": ayse.id,
        "ayse_profile": ayse_profile.id,
        "mehmet": mehmet.id,
        "selin": selin.id,
        "can": can.id,
        "slot_10": slot_10.id,
        "slot_11": slot_11.id,
    }
    db.close()
    return ids


def _auth(user_id):
    return {"Authorization": f"Bearer {create_access_token(user_id)}"}


def _request(client, user_id, slot_id, course_id, note=None):
    payload = {"slot_id": slot_id, "course_id": course_id}
    if note is not None:
        payload["request_note"] = note
    return client.post("/appointments", json=payload, headers=_auth(user_id))


def _act(client, user_id, appointment_id, action):
    return client.patch(f"/appointments/{appointment_id}/{action}", headers=_auth(user_id))


# --- 1. Slot Yeniden Kullanımı ve Çakışma Sınırları ---


def test_slot_reopens_after_pending_cancellation(client, world):
    """Öğrenci bekleyen talebini iptal edince slot tekrar müsait olmalı ve başka öğrenci talep atabilmeli."""
    created = _request(client, world["mehmet"], world["slot_10"], world["mat"])
    assert created.status_code == 201
    appt_id = created.json()["id"]

    cancelled = _act(client, world["mehmet"], appt_id, "cancel")
    assert cancelled.status_code == 200
    assert cancelled.json()["status"] == "cancelled"

    slots_res = client.get(f"/mentors/{world['ayse_profile']}/available-slots", headers=_auth(world["selin"]))

    assert slots_res.status_code == 200
    assert any(s["id"] == world["slot_10"] for s in slots_res.json())

    second_req = _request(client, world["selin"], world["slot_10"], world["mat"])
    assert second_req.status_code == 201


def test_slot_reopens_after_approved_cancellation(client, world):
    """Onaylanmış randevu başlangıçtan önce iptal edildiğinde slot yeniden açılmalı."""
    appt_id = _request(client, world["mehmet"], world["slot_10"], world["mat"]).json()["id"]
    assert _act(client, world["ayse"], appt_id, "approve").status_code == 200
    assert _act(client, world["ayse"], appt_id, "cancel").status_code == 200

    rebook = _request(client, world["selin"], world["slot_10"], world["mat"])
    assert rebook.status_code == 201


def test_second_student_cannot_request_occupied_pending_or_approved_slot(client, world):
    """Bir slotta aktif (pending/approved) talep varken başka öğrencinin talebi 409 dönmeli."""
    appt_id = _request(client, world["mehmet"], world["slot_10"], world["mat"]).json()["id"]

    conflict_pending = _request(client, world["selin"], world["slot_10"], world["mat"])
    assert conflict_pending.status_code == 409

    assert _act(client, world["ayse"], appt_id, "approve").status_code == 200
    conflict_approved = _request(client, world["selin"], world["slot_10"], world["mat"])
    assert conflict_approved.status_code == 409


# --- 2. Durum Geçişi Kilitleri & allowed_actions Sözleşmesi ---


def test_completed_appointment_cannot_be_cancelled(client, session_factory, world):
    """Tamamlanmış (completed) bir randevu sonradan iptal edilememeli (409)."""
    db = session_factory()
    past_slot = _create_slot(db, world["ayse"], NOW - timedelta(hours=3), 60)
    appt = Appointment(
        slot_id=past_slot.id,
        mentee_user_id=world["mehmet"],
        course_id=world["mat"],
        status="completed",
    )
    db.add(appt)
    db.commit()
    appt_id = appt.id
    db.close()

    res = _act(client, world["ayse"], appt_id, "cancel")
    assert res.status_code == 409


@pytest.mark.parametrize("second_action", ["approve", "reject", "cancel", "complete"])
def test_terminal_states_block_further_transitions(client, world, second_action):
    """Reddedilmiş veya iptal edilmiş randevuda hiçbir aksiyon tekrar çalışmamalı (409)."""
    appt_id = _request(client, world["mehmet"], world["slot_10"], world["mat"]).json()["id"]
    assert _act(client, world["ayse"], appt_id, "reject").status_code == 200

    res = _act(client, world["ayse"], appt_id, second_action)
    assert res.status_code == 409


def test_allowed_actions_matrix_for_mentor_and_mentee(client, world):
    """Pending -> Approved -> Cancelled akışında allowed_actions rollere göre doğru dönmeli."""
    created = _request(client, world["mehmet"], world["slot_10"], world["mat"]).json()
    appt_id = created["id"]

    # Pending: mentee cancel yapabilir; mentör approve + reject yapabilir
    assert set(created["allowed_actions"]) == {"cancel"}
    mentor_view = client.get(f"/appointments/{appt_id}", headers=_auth(world["ayse"])).json()
    assert set(mentor_view["allowed_actions"]) == {"approve", "reject"}

    # Approved (gelecek slot): henüz saati gelmediği için iptal açık; Faz 5'ten beri
    # onaylı randevuda mesajlaşma da açık (§19)
    approved = client.patch(f"/appointments/{appt_id}/approve", headers=_auth(world["ayse"])).json()
    assert set(approved["allowed_actions"]) == {"cancel", "message"}
    mentee_approved = client.get(f"/appointments/{appt_id}", headers=_auth(world["mehmet"])).json()
    assert set(mentee_approved["allowed_actions"]) == {"cancel", "message"}

    # Cancelled: terminal durum, hiçbir aksiyon kalmamalı
    cancelled = client.patch(f"/appointments/{appt_id}/cancel", headers=_auth(world["mehmet"])).json()
    assert cancelled["allowed_actions"] == []





# --- 3. Yetkilendirme, Doğrulama ve Sınır Değer Kontrolleri ---


def test_unauthenticated_requests_return_401(client, world):
    """Token gönderilmeden randevu uç noktalarına erişim 401 dönmeli."""
    assert client.get("/appointments").status_code == 401
    assert client.post("/appointments", json={"slot_id": world["slot_10"], "course_id": world["mat"]}).status_code == 401
    assert client.patch("/appointments/1/approve").status_code == 401


def test_unverified_user_cannot_list_or_view_appointments(client, world):
    """E-postası doğrulanmamış kullanıcı (Can) randevu uç noktalarından 403 almalı."""
    assert client.get("/appointments", headers=_auth(world["can"])).status_code == 403
    assert client.get(f"/mentors/{world['ayse_profile']}/available-slots", headers=_auth(world["can"])).status_code == 403



def test_nonexistent_appointment_returns_404(client, world):
    """Veritabanında olmayan randevu ID'si detay ve aksiyonlarda 404 dönmeli."""
    assert client.get("/appointments/999999", headers=_auth(world["mehmet"])).status_code == 404
    assert _act(client, world["ayse"], 999999, "approve").status_code == 404


@pytest.mark.parametrize("query", ["limit=0", "limit=101", "offset=-1"])
def test_list_pagination_invalid_bounds_return_422(client, world, query):
    """Geçersiz limit/offset sınır değerleri 422 dönmeli."""
    res = client.get(f"/appointments?{query}", headers=_auth(world["mehmet"]))
    assert res.status_code == 422


# --- 4. Güvenlik (XSS / SQLi Not Girdisi) ve Bildirim Zinciri ---


@pytest.mark.parametrize(
    "malicious_note",
    [
        "<script>alert('xss')</script>",
        "'; DROP TABLE appointments; --",
        "\" OR 1=1 -- <img src=x onerror=alert(1)>",
    ],
)
def test_appointment_note_stores_xss_and_sqli_payloads_safely(client, world, malicious_note):
    """Randevu notundaki XSS/SQLi payload'ları hata sızdırmadan düz metin olarak saklanmalı."""
    res = _request(client, world["mehmet"], world["slot_10"], world["mat"], note=malicious_note)
    assert res.status_code == 201
    body = res.json()
    assert body["request_note"] == malicious_note

    detail = client.get(f"/appointments/{body['id']}", headers=_auth(world["ayse"]))
    assert detail.status_code == 200
    assert detail.json()["request_note"] == malicious_note


def test_full_notification_chain_actors_and_recipients(client, session_factory, world):
    """Talep -> Onay -> İptal zincirinde bildirim alıcıları ve aktörleri doğru kaydedilmeli."""
    appt_id = _request(client, world["mehmet"], world["slot_10"], world["mat"]).json()["id"]
    _act(client, world["ayse"], appt_id, "approve")
    _act(client, world["mehmet"], appt_id, "cancel")

    db = session_factory()
    notifs = db.scalars(select(Notification).order_by(Notification.id)).all()
    db.close()

    assert len(notifs) == 3
    assert (notifs[0].recipient_user_id, notifs[0].actor_user_id) == (world["ayse"], world["mehmet"])
    assert (notifs[1].recipient_user_id, notifs[1].actor_user_id) == (world["mehmet"], world["ayse"])
    assert (notifs[2].recipient_user_id, notifs[2].actor_user_id) == (world["ayse"], world["mehmet"])
