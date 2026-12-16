"""Faz 5 QA Genisletilmis Sinir, Yetki ve Guvenlik Testleri: Engelleme & Sikayet (UC-7).

Sorumlu: Hilal Zeynep Karaca (QA)
"""

from test_appointments_api import (  # noqa: F401
    add_appointment,
    client,
    h,
    request,
    session_factory,
    token_settings,
    world,
)


def _appt(session_factory, world, status_="pending"):
    return add_appointment(session_factory, world["ayse_10"], world["mehmet"], world["mat"], status_)


def test_qa_unauthenticated_and_unverified_access_to_blocks_and_complaints(client, session_factory, world):
    appt = _appt(session_factory, world)

    # Giris yapmamis kullanici (401)
    assert client.get("/blocks").status_code == 401
    assert client.delete(f"/blocks/{world['ayse']}").status_code == 401
    assert client.get("/complaints").status_code == 401
    assert client.post(
        f"/appointments/{appt}/complaints",
        json={"category": "other", "description": "Yetkisiz erisim denemesi."},
    ).status_code == 401

    # E-postasini dogrulamamis kullanici (403)
    assert client.get("/blocks", headers=h(world["can"])).status_code == 403
    assert client.get("/complaints", headers=h(world["can"])).status_code == 403
    assert client.post(
        f"/appointments/{appt}/complaints",
        json={"category": "other", "description": "Dogrulanmamis hesap denemesi."},
        headers=h(world["can"]),
    ).status_code == 403


def test_qa_complaint_description_exact_upper_boundary_2000_chars(client, session_factory, world):
    appt = _appt(session_factory, world)

    ok_resp = client.post(
        f"/appointments/{appt}/complaints",
        json={"category": "other", "description": "a" * 2000},
        headers=h(world["mehmet"]),
    )
    assert ok_resp.status_code == 201
    assert len(ok_resp.json()["description"]) == 2000


def test_qa_mutual_blocking_and_partial_unblock_still_blocks_appointments(client, session_factory, world):
    appt = _appt(session_factory, world, "cancelled")

    # Iki taraf da birbirini engelleyebilir
    r1 = client.post("/blocks", json={"appointment_id": appt}, headers=h(world["mehmet"]))
    r2 = client.post("/blocks", json={"appointment_id": appt}, headers=h(world["ayse"]))
    assert r1.status_code == 201
    assert r2.status_code == 201

    # Mehmet engelini kaldirsa bile Ayse'nin engeli surdugu icin randevu hala 403 olmali
    assert client.delete(f"/blocks/{world['ayse']}", headers=h(world["mehmet"])).status_code == 204
    req = request(client, world["mehmet"], world["ayse_11"], world["mat"])
    assert req.status_code == 403


def test_qa_complaint_does_not_implicitly_block_user(client, session_factory, world):
    appt = _appt(session_factory, world, "cancelled")

    comp = client.post(
        f"/appointments/{appt}/complaints",
        json={"category": "no_show", "description": "Toplantiya zamaninda katilmadi."},
        headers=h(world["mehmet"]),
    )
    assert comp.status_code == 201

    # Sikayet tek basina engelleme olusturmaz; yeni randevu talebi acik kalir
    req = request(client, world["mehmet"], world["ayse_11"], world["mat"])
    assert req.status_code == 201


def test_qa_invalid_and_negative_ids_on_blocks_and_complaints(client, world):
    assert client.delete("/blocks/0", headers=h(world["mehmet"])).status_code in (404, 422)
    assert client.delete("/blocks/-5", headers=h(world["mehmet"])).status_code in (404, 422)
    assert client.post("/blocks", json={"appointment_id": -1}, headers=h(world["mehmet"])).status_code in (404, 422)
    assert client.post(
        "/appointments/0/complaints",
        json={"category": "other", "description": "Gecersiz randevu kimligi testi."},
        headers=h(world["mehmet"]),
    ).status_code in (404, 422)


def test_qa_empty_lists_for_clean_user(client, world):
    blocks = client.get("/blocks", headers=h(world["zeynep"])).json()
    complaints = client.get("/complaints", headers=h(world["zeynep"])).json()

    assert blocks["items"] == []
    assert complaints["items"] == []


def test_qa_block_allowed_after_rejected_or_completed_appointment(client, session_factory, world):
    appt_rejected = _appt(session_factory, world, "rejected")
    res = client.post("/blocks", json={"appointment_id": appt_rejected}, headers=h(world["mehmet"]))
    assert res.status_code == 201
