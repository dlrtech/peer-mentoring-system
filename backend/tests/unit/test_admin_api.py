"""Admin API testleri: yetki, şikâyet kararı ve istatistikler (Faz 5, UC-7, docs/api-contract.md §24).
Sorumlu: Mert. İzlenebilirlik: QR-02 (yetkilendirme), Faz 2 şikâyet kararı (gerekçeli, audit log).

Fixture'lar randevu motoru testlerinden alınır (bellek içi SQLite, aynı demo dünyası).
"""

import os
from datetime import datetime, timezone

os.environ.setdefault("DATABASE_URL", "sqlite://")  # tek başına çalıştırıldığında app importundan önce gerekli

import pytest

from app.models import AppointmentMessage, Complaint, User
from app.services.admin import ALREADY_DECIDED, OWN_COMPLAINT
from scripts.make_admin import make_admin
from test_appointments_api import (  # noqa: F401  (pytest fixture'ları)
    client,
    h,
    session_factory,
    token_settings,
    world,
)
from test_blocks_complaints import appointment, complain

REASON = "Mesaj kayıtları incelendi, hakaret doğrulandı."


@pytest.fixture()
def admin(session_factory):
    db = session_factory()
    user = User(full_name="Yönetici", email="admin@example.com", password_hash="x", is_verified=True, is_admin=True)
    db.add(user)
    db.commit()
    user_id = user.id
    db.close()
    return user_id


@pytest.fixture()
def complaint_id(client, session_factory, world):
    """Mehmet, Ayşe ile olan randevusu için şikâyet açar."""
    return complain(client, world["mehmet"], appointment(session_factory, world)).json()["id"]


def decide(client, user_id, complaint_id, status_="resolved", reason=REASON):
    return client.post(
        f"/admin/complaints/{complaint_id}/decision",
        json={"status": status_, "reason": reason},
        headers=h(user_id),
    )


# --- Yetki (QR-02) -----------------------------------------------------------

ADMIN_ENDPOINTS = [
    ("get", "/admin/complaints"),
    ("get", "/admin/stats"),
    ("post", "/admin/complaints/1/decision"),
    ("get", "/admin/complaints/1/messages"),
]


@pytest.mark.parametrize("method,url", ADMIN_ENDPOINTS)
def test_admin_endpoints_require_login(client, method, url):
    assert client.request(method, url).status_code == 401


@pytest.mark.parametrize("method,url", ADMIN_ENDPOINTS)
def test_regular_user_gets_403(client, world, method, url):
    response = client.request(method, url, headers=h(world["mehmet"]), json={"status": "resolved", "reason": REASON})

    assert response.status_code == 403
    assert response.json()["detail"] == "Bu işlem için yönetici yetkisi gerekir."


def test_unverified_admin_gets_403(client, session_factory, admin):
    db = session_factory()
    db.get(User, admin).is_verified = False
    db.commit()
    db.close()

    assert client.get("/admin/stats", headers=h(admin)).status_code == 403


# --- Şikâyet listesi ---------------------------------------------------------


def test_admin_lists_open_complaints_with_both_parties(client, world, admin, complaint_id):
    body = client.get("/admin/complaints", headers=h(admin)).json()

    assert body["has_more"] is False
    [item] = body["items"]
    assert item["id"] == complaint_id
    assert item["reporter"] == {"id": world["mehmet"], "full_name": "Mehmet Kaya"}
    assert item["reported_user"] == {"id": world["ayse"], "full_name": "Ayşe Yılmaz"}
    assert item["status"] == "open"
    assert item["decision"] is None


def test_list_filters_by_status_and_paginates(client, session_factory, world, admin, complaint_id):
    second = complain(client, world["ayse"], appointment(session_factory, world, "cancelled")).json()["id"]
    decide(client, admin, complaint_id, "dismissed")

    open_page = client.get("/admin/complaints?limit=1", headers=h(admin)).json()
    dismissed = client.get("/admin/complaints?status=dismissed", headers=h(admin)).json()

    assert [item["id"] for item in open_page["items"]] == [second]
    assert open_page["has_more"] is False
    assert [item["id"] for item in dismissed["items"]] == [complaint_id]


def test_invalid_status_filter_returns_422(client, admin):
    assert client.get("/admin/complaints?status=deleted", headers=h(admin)).status_code == 422


# --- Gerekçeli karar (audit log) ---------------------------------------------


def test_decision_is_recorded_with_admin_reason_and_time(client, session_factory, admin, complaint_id):
    response = decide(client, admin, complaint_id, reason=f"  {REASON}  ")

    assert response.status_code == 200
    body = response.json()
    assert body["status"] == "resolved"
    assert body["decision"]["decided_by"] == {"id": admin, "full_name": "Yönetici"}
    assert body["decision"]["reason"] == REASON
    db = session_factory()
    row = db.get(Complaint, complaint_id)
    assert (row.decided_by_user_id, row.decision_reason) == (admin, REASON)
    assert row.decided_at is not None
    db.close()


def test_decision_cannot_be_changed(client, admin, complaint_id):
    decide(client, admin, complaint_id, "resolved")

    response = decide(client, admin, complaint_id, "dismissed", "Fikrimi değiştirdim, reddediyorum.")

    assert response.status_code == 409
    assert response.json()["detail"] == ALREADY_DECIDED


@pytest.mark.parametrize("body", [
    {"status": "resolved", "reason": "kısa"},
    {"status": "resolved", "reason": "x" * 2001},
    {"status": "open", "reason": REASON},
    {"status": "resolved"},
    {"status": "resolved", "reason": REASON, "decided_by_user_id": 1},
])
def test_invalid_decision_body_returns_422(client, admin, complaint_id, body):
    response = client.post(f"/admin/complaints/{complaint_id}/decision", json=body, headers=h(admin))

    assert response.status_code == 422


def test_unknown_complaint_returns_404(client, admin):
    assert decide(client, admin, 999).status_code == 404


def test_admin_cannot_decide_complaint_they_are_party_to(client, session_factory, world, complaint_id):
    db = session_factory()
    db.get(User, world["ayse"]).is_admin = True
    db.commit()
    db.close()

    response = decide(client, world["ayse"], complaint_id, "dismissed")

    assert response.status_code == 403
    assert response.json()["detail"] == OWN_COMPLAINT


def test_reporter_sees_new_status_but_not_admin_details(client, world, admin, complaint_id):
    decide(client, admin, complaint_id, "dismissed")

    [item] = client.get("/complaints", headers=h(world["mehmet"])).json()["items"]

    assert item["status"] == "dismissed"
    assert "decision" not in item


# --- Şikâyet kanıtı: randevu mesajları ---------------------------------------


def add_messages(session_factory, appointment_id, *senders_and_bodies):
    db = session_factory()
    db.add_all(
        AppointmentMessage(appointment_id=appointment_id, sender_user_id=sender, body=body)
        for sender, body in senders_and_bodies
    )
    db.commit()
    db.close()


def test_admin_reads_messages_of_complained_appointment_oldest_first(client, session_factory, world, admin):
    appt = appointment(session_factory, world, "approved")
    other = appointment(session_factory, world, "cancelled")
    add_messages(session_factory, appt, (world["ayse"], "<script>alert(1)</script>"), (world["mehmet"], "Lütfen böyle yazma."))
    add_messages(session_factory, other, (world["ayse"], "Başka randevu, görünmemeli."))
    complaint = complain(client, world["mehmet"], appt).json()["id"]

    first = client.get(f"/admin/complaints/{complaint}/messages?limit=1", headers=h(admin)).json()
    second = client.get(f"/admin/complaints/{complaint}/messages?limit=1&offset=1", headers=h(admin)).json()

    assert first["has_more"] is True and second["has_more"] is False
    [message] = first["items"]
    assert message["sender"] == {"id": world["ayse"], "full_name": "Ayşe Yılmaz"}
    assert message["body"] == "<script>alert(1)</script>"  # QR-11: düz metin olarak aynen döner, istemci kaçışlar
    assert [item["body"] for item in second["items"]] == ["Lütfen böyle yazma."]


def test_messages_stay_readable_after_decision(client, session_factory, world, admin):
    """Denetim: karardan önce yazılmış mesajlar karardan sonra da aynen okunur (Tuğba'nın #61 önerisi)."""
    appt = appointment(session_factory, world, "approved")
    add_messages(session_factory, appt, (world["ayse"], "Karar öncesi kanıt mesajı."))
    complaint = complain(client, world["mehmet"], appt).json()["id"]
    assert decide(client, admin, complaint).status_code == 200

    response = client.get(f"/admin/complaints/{complaint}/messages", headers=h(admin))

    assert response.status_code == 200
    [message] = response.json()["items"]
    assert message["sender"] == {"id": world["ayse"], "full_name": "Ayşe Yılmaz"}
    assert message["body"] == "Karar öncesi kanıt mesajı."


def test_messages_of_unknown_complaint_return_404(client, admin):
    response = client.get("/admin/complaints/999/messages", headers=h(admin))

    assert response.status_code == 404
    assert response.json()["detail"] == "Şikâyet bulunamadı."


@pytest.mark.parametrize("params", ["limit=0", "limit=101", "offset=-1"])
def test_invalid_message_pagination_returns_422(client, admin, complaint_id, params):
    assert client.get(f"/admin/complaints/{complaint_id}/messages?{params}", headers=h(admin)).status_code == 422


# --- İstatistikler -----------------------------------------------------------


def test_stats_counts_users_appointments_and_complaints(client, admin, complaint_id):
    body = client.get("/admin/stats", headers=h(admin)).json()

    # world: 4 kullanıcı (biri doğrulanmamış) + admin; Ayşe ve Zeynep mentör.
    assert body["users"] == {"total": 5, "verified": 4, "mentors": 2}
    assert body["appointments"] == {"pending": 1, "approved": 0, "rejected": 0, "cancelled": 0, "completed": 0}
    assert body["complaints"] == {"open": 1, "resolved": 0, "dismissed": 0}


def test_stats_skip_closed_accounts(client, session_factory, world, admin):
    db = session_factory()
    db.get(User, world["mehmet"]).deleted_at = datetime.now(timezone.utc)  # yalnız deleted_at: filtreyi tek başına sına
    db.commit()
    db.close()

    assert client.get("/admin/stats", headers=h(admin)).json()["users"] == {"total": 4, "verified": 3, "mentors": 2}


# --- make_admin betiği -------------------------------------------------------


def test_make_admin_promotes_verified_user_only(session_factory, world):
    db = session_factory()

    assert make_admin(db, " MEHMET@example.com ").is_admin is True
    with pytest.raises(SystemExit):
        make_admin(db, "can@example.com")  # doğrulanmamış
    with pytest.raises(SystemExit):
        make_admin(db, "yok@example.com")
    db.close()


def test_make_admin_rejects_closed_account(session_factory, world):
    db = session_factory()
    db.get(User, world["mehmet"]).deleted_at = datetime.now(timezone.utc)
    db.commit()

    with pytest.raises(SystemExit, match="Kapatılmış"):
        make_admin(db, "mehmet@example.com")
    assert db.get(User, world["mehmet"]).is_admin is False
    db.close()
