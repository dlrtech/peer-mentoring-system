"""Randevu mesajlaşma QA ve sınır durumları testleri (Faz 5, §19). Sorumlu: Hilal."""

from datetime import datetime, timedelta, timezone

import pytest

from app.models import User
from app.services.account import close_account
from app.services.block import BLOCKED
from test_appointments_api import (  # noqa: F401
    act,
    add_appointment,
    client,
    h,
    request,
    session_factory,
    slot,
    token_settings,
    world,
)


def approved_appointment(session_factory, world):
    return add_appointment(
        session_factory, world["ayse_10"], world["mehmet"], world["mat"], "approved"
    )


def past_approved_appointment(session_factory, world):
    db = session_factory()
    past_slot = slot(
        db, world["ayse"], datetime.now(timezone.utc) - timedelta(hours=2), 60
    )
    db.commit()
    past_slot_id = past_slot.id
    db.close()
    return add_appointment(
        session_factory, past_slot_id, world["mehmet"], world["mat"], "approved"
    )


def send(client, user_id, appointment_id, body="Merhaba"):
    return client.post(
        f"/appointments/{appointment_id}/messages",
        json={"body": body},
        headers=h(user_id),
    )


def thread(client, user_id, appointment_id, **params):
    return client.get(
        f"/appointments/{appointment_id}/messages",
        params=params,
        headers=h(user_id),
    )


def actions(client, user_id, appointment_id):
    return client.get(f"/appointments/{appointment_id}", headers=h(user_id)).json()[
        "allowed_actions"
    ]


# --- 1. Boş geçmiş ve sayfalama sınırları (limit=1, limit=100) -----------------------


def test_empty_message_thread_returns_empty_list_and_has_more_false(
    client, session_factory, world
):
    appointment_id = approved_appointment(session_factory, world)

    response = thread(client, world["mehmet"], appointment_id)

    assert response.status_code == 200
    assert response.json() == {
        "items": [],
        "limit": 50,
        "offset": 0,
        "has_more": False,
    }


@pytest.mark.parametrize("limit", [1, 100])
def test_valid_pagination_boundaries_are_accepted(
    client, session_factory, world, limit
):
    appointment_id = approved_appointment(session_factory, world)
    send(client, world["mehmet"], appointment_id, "İlk mesaj")

    response = thread(client, world["ayse"], appointment_id, limit=limit)

    assert response.status_code == 200
    data = response.json()
    assert data["limit"] == limit
    assert len(data["items"]) == 1
    assert data["has_more"] is False


# --- 2. Gerçek API geçişleri (reject & complete) sonrası mesajlaşma kilidi ---------


def test_reject_endpoint_keeps_messaging_closed(client, world):
    appointment_id = request(
        client, world["mehmet"], world["ayse_10"], world["mat"]
    ).json()["id"]
    act(client, world["ayse"], appointment_id, "reject")

    assert send(client, world["mehmet"], appointment_id).status_code == 409
    assert send(client, world["ayse"], appointment_id).status_code == 409
    assert "message" not in actions(client, world["mehmet"], appointment_id)


def test_complete_endpoint_switches_messaging_to_read_only(
    client, session_factory, world
):
    appointment_id = past_approved_appointment(session_factory, world)
    assert send(client, world["mehmet"], appointment_id, "Ders bitti mi?").status_code == 201

    completed = act(client, world["ayse"], appointment_id, "complete")
    assert completed.status_code == 200
    assert "message" not in completed.json()["allowed_actions"]

    assert send(client, world["ayse"], appointment_id, "Evet bitti").status_code == 409
    history = thread(client, world["mehmet"], appointment_id).json()["items"]
    assert [m["body"] for m in history] == ["Ders bitti mi?"]


# --- 3. Çapraz randevu engeli ve engel kaldırma (unblock) sonrası yeniden açılma ----


def test_block_from_previous_appointment_blocks_messaging_on_new_appointment(
    client, session_factory, world
):
    first_id = add_appointment(
        session_factory,
        world["ayse_11"],
        world["mehmet"],
        world["mat"],
        "completed",
    )
    second_id = approved_appointment(session_factory, world)

    assert (
        client.post(
            "/blocks",
            json={"appointment_id": first_id},
            headers=h(world["ayse"]),
        ).status_code
        == 201
    )

    assert "message" not in actions(client, world["mehmet"], second_id)
    blocked_resp = send(client, world["mehmet"], second_id, "Yeni randevudan mesaj")
    assert blocked_resp.status_code == 403
    assert blocked_resp.json()["detail"] == BLOCKED


def test_unblocking_restores_messaging_action_and_sending(
    client, session_factory, world
):
    appointment_id = approved_appointment(session_factory, world)
    client.post(
        "/blocks",
        json={"appointment_id": appointment_id},
        headers=h(world["mehmet"]),
    )
    assert "message" not in actions(client, world["mehmet"], appointment_id)

    unblock_resp = client.delete(
        f"/blocks/{world['ayse']}", headers=h(world["mehmet"])
    )
    assert unblock_resp.status_code == 204

    assert "message" in actions(client, world["mehmet"], appointment_id)
    sent = send(client, world["mehmet"], appointment_id, "Engel kalktı, merhaba.")
    assert sent.status_code == 201
    assert sent.json()["body"] == "Engel kalktı, merhaba."


# --- 4. Kapanmış hesap ve kapalı gönderici senaryoları -----------------------------


def test_closed_account_preserves_old_messages_for_other_party(
    client, session_factory, world
):
    appointment_id = past_approved_appointment(session_factory, world)
    send(client, world["ayse"], appointment_id, "Notları paylaştım.")

    db = session_factory()
    close_account(db, db.get(User, world["ayse"]))
    db.close()

    history = thread(client, world["mehmet"], appointment_id)
    assert history.status_code == 200
    items = history.json()["items"]
    assert len(items) == 1
    assert items[0]["body"] == "Notları paylaştım."
    assert items[0]["sender"]["full_name"] == "Silinmiş kullanıcı"

    assert items[0]["is_mine"] is False


def test_closed_sender_cannot_send_message_even_with_existing_token(
    client, session_factory, world
):
    appointment_id = approved_appointment(session_factory, world)
    headers = h(world["mehmet"])

    db = session_factory()
    db.get(User, world["mehmet"]).deleted_at = datetime.now(timezone.utc)
    db.commit()
    db.close()

    response = client.post(
        f"/appointments/{appointment_id}/messages",
        json={"body": "Kapanmış hesap mesajı"},
        headers=headers,
    )
    assert response.status_code == 401
