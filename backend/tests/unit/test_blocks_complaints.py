"""Engelleme ve şikâyet testleri (Faz 4, docs/api-contract.md §21-22). Sorumlu: Mert.

Fixture'lar randevu motoru testlerinden alınır (bellek içi SQLite, aynı demo dünyası).
"""

from sqlalchemy import func, select

from app.models import Appointment, Complaint, Notification
from app.services.block import BLOCKED
from test_appointments_api import (  # noqa: F401  (pytest fixture'ları)
    add_appointment,
    client,
    h,
    request,
    session_factory,
    token_settings,
    world,
)


def appointment(session_factory, world, status_="pending"):
    """Mehmet (öğrenci) ile Ayşe (mentör) arasında yarın 10:00 randevusu."""
    return add_appointment(session_factory, world["ayse_10"], world["mehmet"], world["mat"], status_)


def block(client, user_id, appointment_id):
    return client.post("/blocks", json={"appointment_id": appointment_id}, headers=h(user_id))


def complain(client, user_id, appointment_id, category="harassment", description="Mesajlarda hakaret etti."):
    return client.post(
        f"/appointments/{appointment_id}/complaints",
        json={"category": category, "description": description},
        headers=h(user_id),
    )


# --- Engelleme ---------------------------------------------------------------


def test_block_resolves_other_party_from_appointment(client, session_factory, world):
    appt = appointment(session_factory, world)

    response = block(client, world["mehmet"], appt)

    assert response.status_code == 201
    assert response.json()["user"] == {"id": world["ayse"], "full_name": "Ayşe Yılmaz"}
    listed = client.get("/blocks", headers=h(world["mehmet"])).json()["items"]
    assert [item["user"]["id"] for item in listed] == [world["ayse"]]


def test_block_target_cannot_be_sent_by_client(client, session_factory, world):
    appt = appointment(session_factory, world)

    response = client.post(
        "/blocks", json={"appointment_id": appt, "user_id": world["zeynep"]}, headers=h(world["mehmet"])
    )

    assert response.status_code == 422


def test_mentee_who_blocked_cannot_request_mentor(client, session_factory, world):
    appt = appointment(session_factory, world, "cancelled")
    block(client, world["mehmet"], appt)

    response = request(client, world["mehmet"], world["ayse_11"], world["mat"])

    assert response.status_code == 403
    assert response.json()["detail"] == BLOCKED


def test_blocked_mentee_cannot_request_with_same_message(client, session_factory, world):
    appt = appointment(session_factory, world, "cancelled")
    block(client, world["ayse"], appt)

    response = request(client, world["mehmet"], world["ayse_11"], world["mat"])

    # Aynı metin: öğrenci kimin kimi engellediğini öğrenemez.
    assert response.status_code == 403
    assert response.json()["detail"] == BLOCKED


def test_block_does_not_affect_other_mentors(client, session_factory, world):
    appt = appointment(session_factory, world, "cancelled")
    block(client, world["mehmet"], appt)

    response = request(client, world["mehmet"], world["zeynep_1030"], world["mat"])

    assert response.status_code == 201


def test_block_does_not_cancel_existing_appointment(client, session_factory, world):
    appt = appointment(session_factory, world, "approved")
    block(client, world["mehmet"], appt)

    db = session_factory()
    assert db.get(Appointment, appt).status == "approved"
    db.close()


def test_pending_request_cannot_be_approved_after_block(client, session_factory, world):
    appt = appointment(session_factory, world, "pending")
    block(client, world["mehmet"], appt)

    response = client.patch(f"/appointments/{appt}/approve", headers=h(world["ayse"]))

    assert response.status_code == 403
    assert response.json()["detail"] == BLOCKED
    db = session_factory()
    assert db.get(Appointment, appt).status == "pending"
    db.close()


def test_blocked_pending_request_can_still_be_rejected_or_cancelled(client, session_factory, world):
    appt = appointment(session_factory, world, "pending")
    block(client, world["mehmet"], appt)

    assert client.patch(f"/appointments/{appt}/cancel", headers=h(world["mehmet"])).status_code == 200


def test_unblock_allows_new_request(client, session_factory, world):
    appt = appointment(session_factory, world, "cancelled")
    block(client, world["mehmet"], appt)

    assert client.delete(f"/blocks/{world['ayse']}", headers=h(world["mehmet"])).status_code == 204
    assert request(client, world["mehmet"], world["ayse_11"], world["mat"]).status_code == 201
    assert client.delete(f"/blocks/{world['ayse']}", headers=h(world["mehmet"])).status_code == 404


def test_blocked_user_cannot_lift_block(client, session_factory, world):
    appt = appointment(session_factory, world)
    block(client, world["mehmet"], appt)

    response = client.delete(f"/blocks/{world['mehmet']}", headers=h(world["ayse"]))

    assert response.status_code == 404


def test_duplicate_block_returns_409(client, session_factory, world):
    appt = appointment(session_factory, world)
    block(client, world["mehmet"], appt)

    assert block(client, world["mehmet"], appt).status_code == 409


def test_block_by_non_party_or_missing_appointment_returns_404(client, session_factory, world):
    appt = appointment(session_factory, world)

    assert block(client, world["zeynep"], appt).status_code == 404
    assert block(client, world["mehmet"], 9999).status_code == 404


def test_block_requires_verified_user(client, session_factory, world):
    appt = appointment(session_factory, world)

    assert client.post("/blocks", json={"appointment_id": appt}).status_code == 401
    assert block(client, world["can"], appt).status_code == 403


def search_ids(client, user_id):
    response = client.get("/mentors/search", params={"course_name": "matematik"}, headers=h(user_id))
    assert response.status_code == 200
    return [item["mentor_id"] for item in response.json()]


def slot_ids(client, user_id, profile_id):
    response = client.get(f"/mentors/{profile_id}/available-slots", headers=h(user_id))
    assert response.status_code == 200
    return [item["id"] for item in response.json()]


def test_mentor_blocked_by_viewer_is_hidden_from_search_and_slots(client, session_factory, world):
    appt = appointment(session_factory, world, "cancelled")
    block(client, world["mehmet"], appt)

    assert search_ids(client, world["mehmet"]) == [world["zeynep_profile"]]
    assert slot_ids(client, world["mehmet"], world["ayse_profile"]) == []


def test_mentor_who_blocked_viewer_stays_visible(client, session_factory, world):
    appt = appointment(session_factory, world, "cancelled")
    block(client, world["ayse"], appt)

    # Ters yön filtrelenmez: öğrenci kimin onu engellediğini aramadan öğrenemez, talepte 403 alır.
    assert world["ayse_profile"] in search_ids(client, world["mehmet"])
    assert world["ayse_11"] in slot_ids(client, world["mehmet"], world["ayse_profile"])


def test_unblocked_mentor_returns_to_search(client, session_factory, world):
    appt = appointment(session_factory, world, "cancelled")
    block(client, world["mehmet"], appt)
    client.delete(f"/blocks/{world['ayse']}", headers=h(world["mehmet"]))

    assert world["ayse_profile"] in search_ids(client, world["mehmet"])
    # Başka öğrencinin sonucu hiç etkilenmez.
    assert world["ayse_profile"] in search_ids(client, world["zeynep"])


# --- Şikâyet -----------------------------------------------------------------


def test_complaint_before_session_ends_without_notification(client, session_factory, world):
    appt = appointment(session_factory, world, "pending")
    db = session_factory()
    before = db.scalar(select(func.count(Notification.id)))
    db.close()

    response = complain(client, world["mehmet"], appt)

    assert response.status_code == 201
    body = response.json()
    assert body["reported_user"] == {"id": world["ayse"], "full_name": "Ayşe Yılmaz"}
    assert body["status"] == "open"
    db = session_factory()
    assert db.scalar(select(func.count(Notification.id))) == before
    db.close()


def test_mentor_can_complain_about_mentee(client, session_factory, world):
    appt = appointment(session_factory, world, "completed")

    response = complain(client, world["ayse"], appt, category="no_show", description="Seansa gelmedi, haber vermedi.")

    assert response.status_code == 201
    assert response.json()["reported_user"]["id"] == world["mehmet"]


def test_duplicate_complaint_returns_409(client, session_factory, world):
    appt = appointment(session_factory, world)
    complain(client, world["mehmet"], appt)

    assert complain(client, world["mehmet"], appt).status_code == 409


def test_complaint_by_non_party_returns_404(client, session_factory, world):
    appt = appointment(session_factory, world)

    assert complain(client, world["zeynep"], appt).status_code == 404


def test_complaint_validation(client, session_factory, world):
    appt = appointment(session_factory, world)

    assert complain(client, world["mehmet"], appt, description="   kısa    ").status_code == 422
    assert complain(client, world["mehmet"], appt, description="x" * 2001).status_code == 422
    assert complain(client, world["mehmet"], appt, category="ceza_ver").status_code == 422
    status_from_client = client.post(
        f"/appointments/{appt}/complaints",
        json={"category": "other", "description": "Durumu ben belirleyeyim.", "status": "resolved"},
        headers=h(world["mehmet"]),
    )
    assert status_from_client.status_code == 422


def test_complaint_text_is_stored_literally(client, session_factory, world):
    appt = appointment(session_factory, world)
    payload = "<script>alert(1)</script>'; DROP TABLE complaints; --"

    response = complain(client, world["mehmet"], appt, category="other", description=payload)

    # QR-11/QR-12: metin olduğu gibi saklanır (parametreli sorgu), React çıktıda kaçışlar.
    assert response.status_code == 201
    assert response.json()["description"] == payload
    db = session_factory()
    assert db.scalar(select(func.count(Complaint.id))) == 1
    db.close()


def test_complaint_list_shows_only_own(client, session_factory, world):
    appt = appointment(session_factory, world)
    complain(client, world["mehmet"], appt)
    complain(client, world["ayse"], appt, category="other", description="Karşı taraf da şikâyet etti.")

    mine = client.get("/complaints", headers=h(world["mehmet"])).json()["items"]

    assert [item["reported_user"]["id"] for item in mine] == [world["ayse"]]
