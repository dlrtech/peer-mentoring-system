"""Randevu mesajları testleri (Faz 5, docs/api-contract.md §19). Sorumlu: Yusuf.

Kural (Faz 5 kararı): yeni mesaj yalnız `approved` randevuda gönderilir; `pending`'de
kapalı, kapanmış randevuda (`rejected`, `cancelled`, `completed`) eski mesajlar okunur.
Fixture'lar randevu motoru testlerinden alınır (bellek içi SQLite).
"""

import pytest
from sqlalchemy import select

from app.models import AppointmentMessage, Appointment, Notification
from app.services.block import BLOCKED
from test_appointments_api import (  # noqa: F401  (pytest fixture'ları)
    act,
    add_appointment,
    client,
    h,
    request,
    session_factory,
    token_settings,
    world,
)

CLOSED = "Mesajlaşma yalnızca onaylanmış randevularda açıktır."


def approved(session_factory, world):
    """Mehmet (öğrenci) ile Ayşe (mentör) arasında onaylı randevu."""
    return add_appointment(session_factory, world["ayse_10"], world["mehmet"], world["mat"], "approved")


def send(client, user_id, appointment_id, body="Merhaba"):
    return client.post(f"/appointments/{appointment_id}/messages", json={"body": body}, headers=h(user_id))


def thread(client, user_id, appointment_id, **params):
    return client.get(f"/appointments/{appointment_id}/messages", params=params, headers=h(user_id))


def actions(client, user_id, appointment_id):
    return client.get(f"/appointments/{appointment_id}", headers=h(user_id)).json()["allowed_actions"]


def set_status(session_factory, appointment_id, status_):
    db = session_factory()
    db.get(Appointment, appointment_id).status = status_
    db.commit()
    db.close()


def new_message_notifications(session_factory, recipient_id):
    db = session_factory()
    rows = db.scalars(
        select(Notification).where(
            Notification.recipient_user_id == recipient_id,
            Notification.notification_type == "new_message",
        )
    ).all()
    db.close()
    return rows


# --- Gönderme ve okuma -----------------------------------------------------------


def test_both_parties_can_message_on_approved_appointment(client, session_factory, world):
    appointment_id = approved(session_factory, world)

    first = send(client, world["mehmet"], appointment_id, "  Türev sorularını getireceğim.  ")
    second = send(client, world["ayse"], appointment_id, "Tamam, görüşürüz.")

    assert first.status_code == 201 and second.status_code == 201
    body = first.json()
    assert body["body"] == "Türev sorularını getireceğim."  # baştaki/sondaki boşluk silinir
    assert body["sender"] == {"id": world["mehmet"], "full_name": "Mehmet Kaya"}
    assert body["is_mine"] is True and body["appointment_id"] == appointment_id

    as_mentor = thread(client, world["ayse"], appointment_id).json()
    assert [item["body"] for item in as_mentor["items"]] == ["Türev sorularını getireceğim.", "Tamam, görüşürüz."]
    assert [item["is_mine"] for item in as_mentor["items"]] == [False, True]
    assert as_mentor["has_more"] is False


def test_message_notifies_only_the_other_party(client, session_factory, world):
    appointment_id = approved(session_factory, world)

    send(client, world["mehmet"], appointment_id)

    to_mentor = new_message_notifications(session_factory, world["ayse"])
    assert len(to_mentor) == 1
    assert to_mentor[0].appointment_id == appointment_id
    assert to_mentor[0].message == "Mehmet Kaya size mesaj gönderdi."
    assert new_message_notifications(session_factory, world["mehmet"]) == []


def test_messages_are_paginated_oldest_first(client, session_factory, world):
    appointment_id = approved(session_factory, world)
    for index in range(3):
        send(client, world["mehmet"], appointment_id, f"mesaj {index}")

    page = thread(client, world["ayse"], appointment_id, limit=2).json()
    rest = thread(client, world["ayse"], appointment_id, limit=2, offset=2).json()

    assert [item["body"] for item in page["items"]] == ["mesaj 0", "mesaj 1"]
    assert page["has_more"] is True
    assert [item["body"] for item in rest["items"]] == ["mesaj 2"]
    assert rest["has_more"] is False


@pytest.mark.parametrize("params", [{"limit": 0}, {"limit": 101}, {"offset": -1}])
def test_invalid_pagination_returns_422(client, session_factory, world, params):
    appointment_id = approved(session_factory, world)

    assert thread(client, world["mehmet"], appointment_id, **params).status_code == 422


# --- Randevu durumu --------------------------------------------------------------


def test_pending_appointment_has_no_messaging(client, world):
    appointment_id = request(client, world["mehmet"], world["ayse_10"], world["mat"]).json()["id"]

    for user_id in (world["mehmet"], world["ayse"]):
        response = send(client, user_id, appointment_id)
        assert response.status_code == 409
        assert response.json()["detail"] == CLOSED
        assert "message" not in actions(client, user_id, appointment_id)


@pytest.mark.parametrize("closed_status", ["rejected", "cancelled", "completed"])
def test_closed_appointment_keeps_old_messages_read_only(client, session_factory, world, closed_status):
    appointment_id = approved(session_factory, world)
    send(client, world["mehmet"], appointment_id, "Onaydan sonra yazdım.")
    set_status(session_factory, appointment_id, closed_status)

    response = send(client, world["ayse"], appointment_id)

    assert response.status_code == 409
    assert response.json()["detail"] == CLOSED
    assert [item["body"] for item in thread(client, world["ayse"], appointment_id).json()["items"]] == [
        "Onaydan sonra yazdım."
    ]
    assert "message" not in actions(client, world["ayse"], appointment_id)


def test_approval_opens_messaging_and_cancel_closes_it(client, world):
    appointment_id = request(client, world["mehmet"], world["ayse_10"], world["mat"]).json()["id"]
    assert "message" not in actions(client, world["mehmet"], appointment_id)

    approved_view = act(client, world["ayse"], appointment_id, "approve").json()
    assert "message" in approved_view["allowed_actions"]
    assert sorted(actions(client, world["mehmet"], appointment_id)) == ["cancel", "message"]

    cancelled_view = act(client, world["mehmet"], appointment_id, "cancel").json()
    assert cancelled_view["allowed_actions"] == []


# --- Yetki ------------------------------------------------------------------------


def test_non_party_and_missing_appointment_get_404(client, session_factory, world):
    appointment_id = approved(session_factory, world)

    assert send(client, world["zeynep"], appointment_id).status_code == 404
    assert thread(client, world["zeynep"], appointment_id).status_code == 404
    assert send(client, world["mehmet"], 9999).status_code == 404
    assert thread(client, world["mehmet"], 9999).status_code == 404


def test_messages_require_authentication(client, session_factory, world):
    appointment_id = approved(session_factory, world)

    assert client.get(f"/appointments/{appointment_id}/messages").status_code == 401
    assert client.post(f"/appointments/{appointment_id}/messages", json={"body": "x"}).status_code == 401


# --- Engelleme -------------------------------------------------------------------


@pytest.mark.parametrize("blocker", ["mehmet", "ayse"])
def test_block_stops_new_messages_in_both_directions_but_keeps_history(client, session_factory, world, blocker):
    appointment_id = approved(session_factory, world)
    send(client, world["mehmet"], appointment_id, "Engelden önce.")
    assert client.post("/blocks", json={"appointment_id": appointment_id}, headers=h(world[blocker])).status_code == 201

    for user_id in (world["mehmet"], world["ayse"]):
        response = send(client, user_id, appointment_id)
        assert response.status_code == 403
        assert response.json()["detail"] == BLOCKED
        assert "message" not in actions(client, user_id, appointment_id)
        assert [i["body"] for i in thread(client, user_id, appointment_id).json()["items"]] == ["Engelden önce."]


def test_block_hides_approve_for_pending_request(client, world):
    """#43 kararı: engelden sonra bekleyen talep onaylanamaz; buton da gizlenir."""
    appointment_id = request(client, world["mehmet"], world["ayse_10"], world["mat"]).json()["id"]
    client.post("/blocks", json={"appointment_id": appointment_id}, headers=h(world["mehmet"]))

    mentor_actions = actions(client, world["ayse"], appointment_id)
    listed = client.get("/appointments", params={"role": "mentor"}, headers=h(world["ayse"])).json()["items"]

    assert mentor_actions == ["reject"]
    assert listed[0]["allowed_actions"] == ["reject"]
    assert act(client, world["ayse"], appointment_id, "approve").status_code == 403


def test_list_computes_block_per_counterpart(client, session_factory, world):
    """Liste, engeli randevu başına doğru karşı tarafa uygular (toplu sorgu)."""
    with_ayse = approved(session_factory, world)
    with_zeynep = add_appointment(session_factory, world["zeynep_1030"], world["mehmet"], world["mat"], "approved")
    client.post("/blocks", json={"appointment_id": with_ayse}, headers=h(world["mehmet"]))

    items = client.get("/appointments", headers=h(world["mehmet"])).json()["items"]
    by_id = {item["id"]: item["allowed_actions"] for item in items}

    assert "message" not in by_id[with_ayse]
    assert "message" in by_id[with_zeynep]


# --- Gövde doğrulaması -------------------------------------------------------------


@pytest.mark.parametrize("payload", [{"body": ""}, {"body": "   \n\t "}, {"body": "x" * 2001}, {}, {"body": "x", "extra": 1}])
def test_invalid_body_returns_422_and_stores_nothing(client, session_factory, world, payload):
    appointment_id = approved(session_factory, world)

    response = client.post(f"/appointments/{appointment_id}/messages", json=payload, headers=h(world["mehmet"]))

    assert response.status_code == 422
    db = session_factory()
    assert db.scalars(select(AppointmentMessage)).all() == []
    db.close()


def test_body_limit_is_counted_after_stripping(client, session_factory, world):
    appointment_id = approved(session_factory, world)

    response = send(client, world["mehmet"], appointment_id, "  " + "x" * 2000 + "  ")

    assert response.status_code == 201
    assert len(response.json()["body"]) == 2000


# --- Mert'in #59 güvenlik incelemesi ------------------------------------------------


def test_consecutive_messages_keep_one_unread_notification(client, session_factory, world):
    """Aynı randevuda okunmamış "yeni mesaj" bildirimi varken yenisi eklenmez; okununca
    sonraki mesaj yine bildirim üretir."""
    appointment_id = approved(session_factory, world)

    for index in range(3):
        send(client, world["mehmet"], appointment_id, f"mesaj {index}")
    first = new_message_notifications(session_factory, world["ayse"])
    assert len(first) == 1

    assert client.patch(f"/notifications/{first[0].id}/read", headers=h(world["ayse"])).status_code == 200
    send(client, world["mehmet"], appointment_id, "okuduktan sonra")
    assert len(new_message_notifications(session_factory, world["ayse"])) == 2


def test_notification_dedup_is_per_appointment(client, session_factory, world):
    with_ayse = approved(session_factory, world)
    other = add_appointment(session_factory, world["ayse_11"], world["mehmet"], world["mat"], "approved")

    send(client, world["mehmet"], with_ayse)
    send(client, world["mehmet"], other)

    assert {n.appointment_id for n in new_message_notifications(session_factory, world["ayse"])} == {with_ayse, other}


def test_message_rate_limit_returns_429_per_user(client, session_factory, world):
    """QR-10: kullanıcı başına dakikada 20 mesaj; aşınca 429 + Retry-After, mesaj kaydedilmez.
    Sınır kullanıcıya özeldir; karşı taraf yazmaya devam edebilir."""
    appointment_id = approved(session_factory, world)
    for index in range(20):
        assert send(client, world["mehmet"], appointment_id, f"{index}").status_code == 201

    blocked = send(client, world["mehmet"], appointment_id, "21. mesaj")

    assert blocked.status_code == 429
    assert blocked.json()["detail"] == "Çok hızlı mesaj gönderiyorsunuz. Lütfen biraz bekleyip tekrar deneyin."
    assert int(blocked.headers["Retry-After"]) >= 1
    assert thread(client, world["ayse"], appointment_id, limit=100).json()["items"][-1]["body"] == "19"
    assert send(client, world["ayse"], appointment_id, "mentör yazabilir").status_code == 201


def test_html_body_is_stored_and_returned_unchanged(client, session_factory, world):
    """QR-11: gövde HTML olarak yorumlanmaz, olduğu gibi saklanıp döner; kaçışlama
    arayüzün işidir (React metni kaçışlar, #60'ta dangerouslySetInnerHTML yok)."""
    appointment_id = approved(session_factory, world)
    payload = '<script>alert(1)</script><img src=x onerror="alert(2)">'

    sent = send(client, world["mehmet"], appointment_id, payload)

    assert sent.status_code == 201
    assert sent.json()["body"] == payload
    assert thread(client, world["ayse"], appointment_id).json()["items"][0]["body"] == payload
