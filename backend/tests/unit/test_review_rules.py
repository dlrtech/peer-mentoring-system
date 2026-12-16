"""Değerlendirme kuralı testleri (Faz 5). Sorumlu: Yusuf.

Kural (grupta anlaşıldı, §18 "Değerlendirme kuralı"): yalnız randevunun öğrencisi,
`completed` randevuyu veya bitişi geçmiş `approved` randevuyu, mentör hesabı kapalıysa
(Berat'ın #51 notu) ya da bitişten 24 saat geçmişse (Mert'in #65 notu), bir kez
değerlendirebilir. Randevu durumu değişmez. Kural motorda tek yerdedir: allowed_actions'taki "review" ve Hilal'in
uç noktasının çağıracağı load_reviewable() aynı _rejection() kuralını kullanır.
"""

from datetime import datetime, timedelta, timezone

import pytest
from fastapi import HTTPException

from app.models import AppointmentReview, User
from app.services.appointment import (
    ALREADY_REVIEWED,
    MENTEE_ONLY,
    NOT_FOUND,
    NOT_REVIEWABLE,
    load_reviewable,
)
from test_appointments_api import (  # noqa: F401  (pytest fixture'ları)
    NOW,
    add_appointment,
    add_slot,
    client,
    h,
    session_factory,
    token_settings,
    world,
)


def past_appointment(session_factory, world, status_):
    """Mehmet (öğrenci) ile Ayşe (mentör) arasında dün biten randevu."""
    slot_id = add_slot(session_factory, world["ayse"], NOW - timedelta(days=1))
    return add_appointment(session_factory, slot_id, world["mehmet"], world["mat"], status_)


def add_review(session_factory, appointment_id, rating=4):
    db = session_factory()
    db.add(AppointmentReview(appointment_id=appointment_id, rating=rating))
    db.commit()
    db.close()


def close_account(session_factory, user_id):
    db = session_factory()
    db.get(User, user_id).deleted_at = datetime.now(timezone.utc)
    db.commit()
    db.close()


def view(client, user_id, appointment_id):
    return client.get(f"/appointments/{appointment_id}", headers=h(user_id)).json()


def check(session_factory, user_id, appointment_id):
    """load_reviewable'ı doğrudan çağırır: 'ok' veya (HTTP kodu, detail)."""
    db = session_factory()
    try:
        load_reviewable(db, db.get(User, user_id), appointment_id)
        return "ok"
    except HTTPException as exc:
        return exc.status_code, exc.detail
    finally:
        db.rollback()
        db.close()


# --- allowed_actions ve my_rating -------------------------------------------------


def test_completed_appointment_offers_review_only_to_mentee(client, session_factory, world):
    appointment_id = past_appointment(session_factory, world, "completed")

    mentee = view(client, world["mehmet"], appointment_id)
    mentor = view(client, world["ayse"], appointment_id)

    assert mentee["allowed_actions"] == ["review"]
    assert mentee["my_rating"] is None
    assert "review" not in mentor["allowed_actions"]
    assert mentor["my_rating"] is None


def test_reviewed_appointment_hides_review_and_shows_my_rating(client, session_factory, world):
    appointment_id = past_appointment(session_factory, world, "completed")
    add_review(session_factory, appointment_id, rating=5)

    mentee = view(client, world["mehmet"], appointment_id)
    mentor = view(client, world["ayse"], appointment_id)

    assert "review" not in mentee["allowed_actions"]
    assert mentee["my_rating"] == 5
    assert mentor["my_rating"] is None  # mentör kendi verdiği bir puan görmez


@pytest.mark.parametrize("status_", ["pending", "approved", "rejected", "cancelled"])
def test_non_completed_appointment_is_not_reviewable(client, session_factory, world, status_):
    appointment_id = past_appointment(session_factory, world, status_)

    assert "review" not in view(client, world["mehmet"], appointment_id)["allowed_actions"]
    assert check(session_factory, world["mehmet"], appointment_id) == (409, NOT_REVIEWABLE)


def test_list_returns_review_and_my_rating_per_appointment(client, session_factory, world):
    reviewed = past_appointment(session_factory, world, "completed")
    add_review(session_factory, reviewed, rating=3)
    open_one = add_appointment(
        session_factory,
        add_slot(session_factory, world["zeynep"], NOW - timedelta(days=2)),
        world["mehmet"],
        world["mat"],
        "completed",
    )

    items = client.get("/appointments", params={"status": "completed"}, headers=h(world["mehmet"])).json()["items"]
    by_id = {item["id"]: item for item in items}

    assert by_id[reviewed]["my_rating"] == 3 and "review" not in by_id[reviewed]["allowed_actions"]
    assert by_id[open_one]["my_rating"] is None and by_id[open_one]["allowed_actions"] == ["review"]


# --- Mentör hesabı kapalı istisnası (Berat'ın #51 notu) --------------------------------


def test_approved_after_end_is_reviewable_when_mentor_account_closed(client, session_factory, world):
    appointment_id = past_appointment(session_factory, world, "approved")
    assert check(session_factory, world["mehmet"], appointment_id) == (409, NOT_REVIEWABLE)

    close_account(session_factory, world["ayse"])

    assert "review" in view(client, world["mehmet"], appointment_id)["allowed_actions"]
    assert check(session_factory, world["mehmet"], appointment_id) == "ok"


def test_approved_not_yet_ended_is_not_reviewable_even_if_mentor_closed(session_factory, world):
    starts = NOW - timedelta(minutes=30)  # devam ediyor, 30 dk sonra biter
    slot_id = add_slot(session_factory, world["ayse"], starts)
    appointment_id = add_appointment(session_factory, slot_id, world["mehmet"], world["mat"], "approved")
    close_account(session_factory, world["ayse"])

    assert check(session_factory, world["mehmet"], appointment_id) == (409, NOT_REVIEWABLE)


# --- load_reviewable (Hilal'in uç noktasının ortak kuralı) ---------------------------


def test_load_reviewable_accepts_mentee_of_completed_appointment(session_factory, world):
    appointment_id = past_appointment(session_factory, world, "completed")

    assert check(session_factory, world["mehmet"], appointment_id) == "ok"


def test_load_reviewable_error_codes(session_factory, world):
    appointment_id = past_appointment(session_factory, world, "completed")

    assert check(session_factory, world["ayse"], appointment_id) == (403, MENTEE_ONLY)
    assert check(session_factory, world["zeynep"], appointment_id) == (404, NOT_FOUND)
    assert check(session_factory, world["mehmet"], 9999) == (404, NOT_FOUND)

    add_review(session_factory, appointment_id)
    assert check(session_factory, world["mehmet"], appointment_id) == (409, ALREADY_REVIEWED)


def test_load_reviewable_rejects_closed_mentee_account(session_factory, world):
    appointment_id = past_appointment(session_factory, world, "completed")
    close_account(session_factory, world["mehmet"])

    assert check(session_factory, world["mehmet"], appointment_id)[0] == 401


# --- 24 saat kuralı (Mert'in #65 notu; Hilal ve Tuğba onayladı) ----------------------


def approved_ended(session_factory, world, ended_ago):
    """`ended_ago` önce biten (60 dk'lık) onaylı randevu; mentör hesabı açık.

    Şimdiki zaman burada alınır, modül yüklenirken alınan NOW değil: tam koşu bir dakikadan
    uzun sürünce "24 saate 1 dakika kala" sınırı NOW ile aşılıyor ve test rastgele düşüyordu."""
    now = datetime.now(timezone.utc)
    slot_id = add_slot(session_factory, world["ayse"], now - ended_ago - timedelta(hours=1))
    return add_appointment(session_factory, slot_id, world["mehmet"], world["mat"], "approved")


def test_approved_is_not_reviewable_before_24_hours(client, session_factory, world):
    appointment_id = approved_ended(session_factory, world, timedelta(hours=23, minutes=59))

    assert "review" not in view(client, world["mehmet"], appointment_id)["allowed_actions"]
    assert check(session_factory, world["mehmet"], appointment_id) == (409, NOT_REVIEWABLE)


def test_approved_is_reviewable_after_24_hours_without_mentor(client, session_factory, world):
    appointment_id = approved_ended(session_factory, world, timedelta(hours=24, minutes=1))

    mentee = view(client, world["mehmet"], appointment_id)
    assert mentee["status"] == "approved"  # durum otomatik değişmez
    assert "review" in mentee["allowed_actions"]
    assert "review" not in view(client, world["ayse"], appointment_id)["allowed_actions"]
    assert check(session_factory, world["mehmet"], appointment_id) == "ok"
    assert check(session_factory, world["ayse"], appointment_id) == (403, MENTEE_ONLY)


def test_24_hours_rule_does_not_open_other_states(session_factory, world):
    """Kural yalnız onaylı randevu için: 24 saatten eski reddedilmiş/iptal edilmiş/bekleyen
    randevu değerlendirilemez."""
    for status_ in ("pending", "rejected", "cancelled"):
        slot_id = add_slot(session_factory, world["ayse"], NOW - timedelta(days=3, hours=len(status_)))
        appointment_id = add_appointment(session_factory, slot_id, world["mehmet"], world["mat"], status_)
        assert check(session_factory, world["mehmet"], appointment_id) == (409, NOT_REVIEWABLE)
