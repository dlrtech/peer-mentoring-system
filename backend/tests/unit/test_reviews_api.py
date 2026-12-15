"""Puanlama ve Yorum (Faz 5, docs/api-contract.md §25) API ve Sınır Testleri. Sorumlu: Hilal."""

import os

os.environ.setdefault("DATABASE_URL", "sqlite://")

from datetime import datetime, timedelta, timezone

import pytest
from fastapi.testclient import TestClient
from sqlalchemy import create_engine
from sqlalchemy.orm import sessionmaker
from sqlalchemy.pool import StaticPool

from app.database import Base, get_db
from app.main import app
from app.models import (
    Appointment,
    Course,
    MentorAvailabilitySlot,
    MentorCourse,
    MentorProfile,
    User,
)
from app.security.password import hash_password
from app.security.rate_limit import ALL_LIMITERS
from app.security.token import create_access_token

PASSWORD = "GucluParola123"
NOW = datetime.now(timezone.utc).replace(microsecond=0)


@pytest.fixture(autouse=True)
def settings(monkeypatch):
    monkeypatch.setenv("SECRET_KEY", "test-secret-key-test-secret-key-0123456789")
    monkeypatch.setenv("ALGORITHM", "HS256")
    monkeypatch.setenv("ACCESS_TOKEN_EXPIRE_MINUTES", "30")
    for limiter in ALL_LIMITERS:
        limiter.reset()


@pytest.fixture()
def session_factory():
    engine = create_engine(
        "sqlite://", connect_args={"check_same_thread": False}, poolclass=StaticPool
    )
    Base.metadata.create_all(engine)
    factory = sessionmaker(bind=engine, autoflush=False, autocommit=False)
    yield factory
    Base.metadata.drop_all(engine)


@pytest.fixture()
def client(session_factory):
    def override_get_db():
        db = session_factory()
        try:
            yield db
        finally:
            db.close()

    app.dependency_overrides[get_db] = override_get_db
    with TestClient(app) as test_client:
        yield test_client
    app.dependency_overrides.clear()


def _add_user(db, full_name: str, email: str, *, verified: bool = True) -> User:
    user = User(
        email=email,
        password_hash=hash_password(PASSWORD),
        full_name=full_name,
        is_verified=verified,
    )
    db.add(user)
    db.flush()
    return user


def _headers(user_id: int) -> dict[str, str]:
    return {"Authorization": f"Bearer {create_access_token(user_id=user_id)}"}


@pytest.fixture()
def scenario(session_factory):
    """Temel değerlendirme senaryosu: Ayşe (mentör), Mehmet (öğrenci), Zeynep (3. kişi)."""
    with session_factory() as db:
        ayse = _add_user(db, "Ayşe Demir", "ayse@istun.edu.tr")
        mehmet = _add_user(db, "Mehmet Kaya", "mehmet@istun.edu.tr")
        zeynep = _add_user(db, "Zeynep Ak", "zeynep@istun.edu.tr")

        course = Course(code="BYM401", name="Yazılım Kalite")
        db.add(course)
        db.flush()

        profile = MentorProfile(user_id=ayse.id, bio="Kalite mentörü", department="YM")
        db.add(profile)
        db.flush()
        db.add(MentorCourse(mentor_id=profile.id, course_id=course.id))

        def make_appointment(status_: str, day_offset: int) -> int:
            slot = MentorAvailabilitySlot(
                mentor_user_id=ayse.id,
                starts_at=NOW + timedelta(days=day_offset),
                ends_at=NOW + timedelta(days=day_offset, hours=1),
            )
            db.add(slot)
            db.flush()
            appt = Appointment(
                slot_id=slot.id,
                course_id=course.id,
                mentee_user_id=mehmet.id,
                status=status_,
            )
            db.add(appt)
            db.flush()
            return appt.id

        completed_id = make_appointment("completed", -2)
        pending_id = make_appointment("pending", 2)
        future_approved_id = make_appointment("approved", 3)
        past_approved_id = make_appointment("approved", -1)
        cancelled_id = make_appointment("cancelled", -3)
        rejected_id = make_appointment("rejected", -4)

        db.commit()
        return {
            "ayse_id": ayse.id,
            "mehmet_id": mehmet.id,
            "zeynep_id": zeynep.id,
            "mentor_profile_id": profile.id,
            "completed_id": completed_id,
            "pending_id": pending_id,
            "future_approved_id": future_approved_id,
            "past_approved_id": past_approved_id,
            "cancelled_id": cancelled_id,
            "rejected_id": rejected_id,
        }


# --- 1. Oluşturma & Başarı Akışı -------------------------------------------------


def test_create_review_with_comment_returns_201(client, scenario):
    res = client.post(
        f"/appointments/{scenario['completed_id']}/reviews",
        json={"rating": 5, "comment": "  Çok verimli bir dersti, teşekkürler.  "},
        headers=_headers(scenario["mehmet_id"]),
    )
    assert res.status_code == 201
    body = res.json()
    assert body["id"] > 0
    assert body["appointment_id"] == scenario["completed_id"]
    assert body["rating"] == 5
    assert body["comment"] == "Çok verimli bir dersti, teşekkürler."
    assert "created_at" in body


def test_create_review_without_comment_returns_201(client, scenario):
    res = client.post(
        f"/appointments/{scenario['completed_id']}/reviews",
        json={"rating": 4},
        headers=_headers(scenario["mehmet_id"]),
    )
    assert res.status_code == 201
    assert res.json()["rating"] == 4
    assert res.json()["comment"] is None


def test_duplicate_review_for_same_appointment_returns_409(client, scenario):
    url = f"/appointments/{scenario['completed_id']}/reviews"
    first = client.post(url, json={"rating": 5}, headers=_headers(scenario["mehmet_id"]))
    assert first.status_code == 201

    second = client.post(url, json={"rating": 3, "comment": "İkinci deneme"}, headers=_headers(scenario["mehmet_id"]))
    assert second.status_code == 409


# --- 2. Yetki & Erişim Kontrolleri ----------------------------------------------


def test_create_review_unauthenticated_returns_401(client, scenario):
    res = client.post(f"/appointments/{scenario['completed_id']}/reviews", json={"rating": 5})
    assert res.status_code == 401


def test_mentor_cannot_review_own_appointment_returns_403(client, scenario):
    res = client.post(
        f"/appointments/{scenario['completed_id']}/reviews",
        json={"rating": 5},
        headers=_headers(scenario["ayse_id"]),
    )
    assert res.status_code == 403


def test_unrelated_user_gets_404(client, scenario):
    res = client.post(
        f"/appointments/{scenario['completed_id']}/reviews",
        json={"rating": 5},
        headers=_headers(scenario["zeynep_id"]),
    )
    assert res.status_code == 404


def test_nonexistent_appointment_returns_404(client, scenario):
    res = client.post(
        "/appointments/999999/reviews",
        json={"rating": 5},
        headers=_headers(scenario["mehmet_id"]),
    )
    assert res.status_code == 404


# --- 3. Randevu Durum Kuralları -------------------------------------------------


@pytest.mark.parametrize(
    "key",
    ["pending_id", "future_approved_id", "past_approved_id", "cancelled_id", "rejected_id"],
)
def test_non_reviewable_appointment_statuses_return_409(client, scenario, key):
    res = client.post(
        f"/appointments/{scenario[key]}/reviews",
        json={"rating": 4},
        headers=_headers(scenario["mehmet_id"]),
    )
    assert res.status_code == 409


def test_past_approved_appointment_becomes_reviewable_when_mentor_deleted(client, scenario):
    """Süresi geçmiş onaylı randevuda mentör hesabını kapatırsa öğrenci değerlendirebilmelidir."""
    del_res = client.post(
        "/auth/delete-account",
        json={"password": PASSWORD},
        headers=_headers(scenario["ayse_id"]),
    )
    assert del_res.status_code == 200

    res = client.post(
        f"/appointments/{scenario['past_approved_id']}/reviews",
        json={"rating": 5, "comment": "Hesap kapanmadan önceki ders için."},
        headers=_headers(scenario["mehmet_id"]),
    )
    assert res.status_code == 201


# --- 4. Girdi Sınır Doğrulamaları (422) -----------------------------------------


@pytest.mark.parametrize(
    "payload",
    [
        {"rating": 0},
        {"rating": 6},
        {"rating": -1},
        {"rating": 4.5},
        {"rating": "5"},
        {"rating": 5, "comment": ""},
        {"rating": 5, "comment": "   "},
        {"rating": 5, "comment": "A" * 1001},
        {"rating": 5, "extra_field": "yasak"},
    ],
)
def test_invalid_review_payloads_return_422(client, scenario, payload):
    res = client.post(
        f"/appointments/{scenario['completed_id']}/reviews",
        json=payload,
        headers=_headers(scenario["mehmet_id"]),
    )
    assert res.status_code == 422


# --- 5. Mentör Değerlendirme Listesi, Gizlilik Eşiği ve Anonimleştirme ---


def _seed_completed_review(session_factory, scenario, rating: int, comment: str | None, created_at: datetime | None = None, mentee_id: int | None = None) -> int:
    from app.models.appointment_review import AppointmentReview

    with session_factory() as db:
        now = created_at or datetime.now(timezone.utc)
        slot = MentorAvailabilitySlot(
            mentor_user_id=scenario["ayse_id"],
            starts_at=now - timedelta(hours=3),
            ends_at=now - timedelta(hours=2),
        )
        db.add(slot)
        db.flush()
        appt = Appointment(
            slot_id=slot.id,
            course_id=db.query(Course).first().id,
            mentee_user_id=scenario["mehmet_id"],
            status="completed",
        )
        db.add(appt)
        db.flush()
        rev = AppointmentReview(appointment_id=appt.id, rating=rating, comment=comment)
        if created_at is not None:
            rev.created_at = created_at
        db.add(rev)
        db.commit()
        return rev.id


def test_list_mentor_reviews_requires_verified_user(client, session_factory, scenario):
    mentor_id = scenario["mentor_profile_id"]
    assert client.get(f"/mentors/{mentor_id}/reviews").status_code == 401

    with session_factory() as db:
        unverified = _add_user(db, "Dogrulanmamis Izleyici", "viewer_unverified@istun.edu.tr", verified=False)
        db.commit()
        unverified_id = unverified.id

    assert client.get(f"/mentors/{mentor_id}/reviews", headers=_headers(unverified_id)).status_code == 403


def test_list_mentor_reviews_hides_items_below_three_reviews_and_strips_rating(client, scenario, session_factory):
    mentor_id = scenario["mentor_profile_id"]
    viewer_headers = _headers(scenario["zeynep_id"])

    client.post(
        f"/appointments/{scenario['completed_id']}/reviews",
        json={"rating": 5, "comment": "Birinci yorum"},
        headers=_headers(scenario["mehmet_id"]),
    )
    _seed_completed_review(session_factory, scenario, 4, "Ikinci yorum")

    below_res = client.get(f"/mentors/{mentor_id}/reviews", headers=viewer_headers)
    assert below_res.status_code == 200
    assert below_res.json() == {"items": [], "limit": 20, "offset": 0, "has_more": False}

    _seed_completed_review(session_factory, scenario, 3, "Ucuncu yorum")
    list_res = client.get(f"/mentors/{mentor_id}/reviews?limit=2&offset=0", headers=viewer_headers)
    assert list_res.status_code == 200
    data = list_res.json()
    assert data["has_more"] is True
    assert len(data["items"]) == 2
    item = data["items"][0]
    assert item["comment"] == "Birinci yorum"
    assert len(item["created_at"]) == 7 and item["created_at"][4] == "-"
    assert "rating" not in item
    assert "mentee_id" not in item
    assert "full_name" not in item


def test_list_mentor_reviews_orders_within_same_month_by_comment_asc(client, scenario, session_factory):
    mentor_id = scenario["mentor_profile_id"]
    viewer_headers = _headers(scenario["zeynep_id"])

    _seed_completed_review(session_factory, scenario, 5, "Zeytin gibi aciklayici", datetime(2026, 12, 20, 10, 0, tzinfo=timezone.utc))
    _seed_completed_review(session_factory, scenario, 4, "Anlasilir anlatim", datetime(2026, 12, 1, 10, 0, tzinfo=timezone.utc))
    _seed_completed_review(session_factory, scenario, 5, "Basta zorlayiciydi", datetime(2026, 12, 10, 10, 0, tzinfo=timezone.utc))

    res = client.get(f"/mentors/{mentor_id}/reviews", headers=viewer_headers)
    assert res.status_code == 200
    items = res.json()["items"]
    assert [item["comment"] for item in items] == [
        "Anlasilir anlatim",
        "Basta zorlayiciydi",
        "Zeytin gibi aciklayici",
    ]
    assert all("id" not in item and "rating" not in item for item in items)
    assert all(item["created_at"] == "2026-12" for item in items)


def _seed_completed_review_by_mentee(session_factory, scenario, mentee_id: int, rating: int, comment: str) -> int:
    from app.models.appointment_review import AppointmentReview

    with session_factory() as db:
        now = datetime.now(timezone.utc)
        slot = MentorAvailabilitySlot(
            mentor_user_id=scenario["ayse_id"],
            starts_at=now - timedelta(hours=3),
            ends_at=now - timedelta(hours=2),
        )
        db.add(slot)
        db.flush()
        appt = Appointment(
            slot_id=slot.id,
            course_id=db.query(Course).first().id,
            mentee_user_id=mentee_id,
            status="completed",
        )
        db.add(appt)
        db.flush()
        rev = AppointmentReview(appointment_id=appt.id, rating=rating, comment=comment)
        db.add(rev)
        db.commit()
        return rev.id


def test_deleted_student_comment_is_anonymized_and_removed_from_list(client, scenario, session_factory):
    mentor_id = scenario["mentor_profile_id"]
    client.post(
        f"/appointments/{scenario['completed_id']}/reviews",
        json={"rating": 4, "comment": "Kapanacak hesap yorumu"},
        headers=_headers(scenario["mehmet_id"]),
    )
    _seed_completed_review_by_mentee(session_factory, scenario, scenario["zeynep_id"], 5, "Kalici yorum 1")
    _seed_completed_review_by_mentee(session_factory, scenario, scenario["zeynep_id"], 5, "Kalici yorum 2")

    del_res = client.post(
        "/auth/delete-account",
        json={"password": PASSWORD},
        headers=_headers(scenario["mehmet_id"]),
    )
    assert del_res.status_code == 200

    list_res = client.get(f"/mentors/{mentor_id}/reviews", headers=_headers(scenario["zeynep_id"]))
    assert list_res.status_code == 200
    comments = [item["comment"] for item in list_res.json()["items"]]
    assert "Kapanacak hesap yorumu" not in comments
    assert comments == ["Kalici yorum 1", "Kalici yorum 2"]


def test_list_reviews_unknown_mentor_returns_404(client, scenario):
    assert client.get("/mentors/999999/reviews", headers=_headers(scenario["zeynep_id"])).status_code == 404


# --- 6. Randevu Yanıtlarında my_rating ve allowed_actions -----------------------


def test_appointment_response_exposes_my_rating_and_review_action(client, scenario):
    appt_id = scenario["completed_id"]
    headers = _headers(scenario["mehmet_id"])

    before = client.get(f"/appointments/{appt_id}", headers=headers)
    assert before.status_code == 200
    assert before.json()["my_rating"] is None
    assert "review" in before.json()["allowed_actions"]

    client.post(
        f"/appointments/{appt_id}/reviews",
        json={"rating": 5},
        headers=headers,
    )

    after = client.get(f"/appointments/{appt_id}", headers=headers)
    assert after.status_code == 200
    assert after.json()["my_rating"] == 5
    assert "review" not in after.json()["allowed_actions"]


# --- 7. Ekstra Sınır, Yetki ve Sayfalama Doğrulamaları (QA) ----------------------


def test_rating_and_comment_exact_boundaries_succeed(client, scenario):
    """Puan alt/üst sınırları (1 ve 5) ile tam 1000 karakterlik yorum kabul edilmelidir."""
    res_min = client.post(
        f"/appointments/{scenario['completed_id']}/reviews",
        json={"rating": 1, "comment": "B" * 1000},
        headers=_headers(scenario["mehmet_id"]),
    )
    assert res_min.status_code == 201
    assert res_min.json()["rating"] == 1
    assert len(res_min.json()["comment"]) == 1000


def test_boolean_rating_is_rejected_with_422(client, scenario):
    """Python'da bool int alt sınıfı olsa da True/False puan olarak 422 ile reddedilmelidir."""
    for val in (True, False):
        res = client.post(
            f"/appointments/{scenario['completed_id']}/reviews",
            json={"rating": val},
            headers=_headers(scenario["mehmet_id"]),
        )
        assert res.status_code == 422


def test_unverified_mentee_cannot_create_review_returns_403(client, session_factory, scenario):
    with session_factory() as db:
        unverified = _add_user(db, "Dogrulanmamis Ogrenci", "unverified@istun.edu.tr", verified=False)
        db.commit()
        unverified_id = unverified.id

    res = client.post(
        f"/appointments/{scenario['completed_id']}/reviews",
        json={"rating": 5},
        headers=_headers(unverified_id),
    )
    assert res.status_code == 403


def test_mentor_view_never_exposes_my_rating_or_review_action(client, scenario):
    """Mentör randevuyu görüntülediğinde my_rating her zaman null ve 'review' aksiyonu gizli olmalıdır."""
    appt_id = scenario["completed_id"]
    client.post(
        f"/appointments/{appt_id}/reviews",
        json={"rating": 5, "comment": "Harika mentör"},
        headers=_headers(scenario["mehmet_id"]),
    )

    mentor_res = client.get(f"/appointments/{appt_id}", headers=_headers(scenario["ayse_id"]))
    assert mentor_res.status_code == 200
    assert mentor_res.json()["my_rating"] is None
    assert "review" not in mentor_res.json()["allowed_actions"]


@pytest.mark.parametrize("query", ["limit=0", "limit=101", "offset=-1"])
def test_list_mentor_reviews_invalid_pagination_returns_422(client, scenario, query):
    mentor_id = scenario["mentor_profile_id"]
    res = client.get(f"/mentors/{mentor_id}/reviews?{query}", headers=_headers(scenario["zeynep_id"]))
    assert res.status_code == 422


def _create_approved_ended_ago(session_factory, scenario, ended_ago: timedelta) -> int:
    with session_factory() as db:
        now = datetime.now(timezone.utc)
        slot = MentorAvailabilitySlot(
            mentor_user_id=scenario["ayse_id"],
            starts_at=now - ended_ago - timedelta(hours=1),
            ends_at=now - ended_ago,
        )
        db.add(slot)
        db.flush()
        appt = Appointment(
            slot_id=slot.id,
            course_id=db.query(Course).first().id,
            mentee_user_id=scenario["mehmet_id"],
            status="approved",
        )
        db.add(appt)
        db.commit()
        return appt.id


def test_approved_appointment_23h59m_after_end_returns_409(client, session_factory, scenario):
    appt_id = _create_approved_ended_ago(session_factory, scenario, timedelta(hours=23, minutes=59))
    res = client.post(
        f"/appointments/{appt_id}/reviews",
        json={"rating": 4, "comment": "Henüz 24 saat dolmadı"},
        headers=_headers(scenario["mehmet_id"]),
    )
    assert res.status_code == 409


def test_approved_appointment_24h01m_after_end_returns_201_and_keeps_approved(client, session_factory, scenario):
    appt_id = _create_approved_ended_ago(session_factory, scenario, timedelta(hours=24, minutes=1))
    res = client.post(
        f"/appointments/{appt_id}/reviews",
        json={"rating": 5, "comment": "24 saat geçti, değerlendirme açık"},
        headers=_headers(scenario["mehmet_id"]),
    )
    assert res.status_code == 201
    assert res.json()["rating"] == 5

    detail = client.get(f"/appointments/{appt_id}", headers=_headers(scenario["mehmet_id"])).json()
    assert detail["status"] == "approved"
    assert detail["my_rating"] == 5
def test_review_comment_is_stored_and_returned_as_plain_text(client, scenario):
    """QR-11/QR-12: yorum HTML olarak yorumlanmaz, aynen saklan?p d?ner; ka???lama istemcide."""
    payload = '<script>alert(1)</script><img src=x onerror="alert(2)">\'; DROP TABLE appointment_reviews; --'
    res = client.post(
        f"/appointments/{scenario['completed_id']}/reviews",
        json={"rating": 4, "comment": payload},
        headers=_headers(scenario["mehmet_id"]),
    )
    assert res.status_code == 201
    assert res.json()["comment"] == payload
