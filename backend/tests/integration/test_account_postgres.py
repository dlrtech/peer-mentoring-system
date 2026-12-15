"""Hesap kapatma eşzamanlılık testi: gerçek PostgreSQL (Faz 5, UC-1, QR-09). Sorumlu: Dilara.

Mert'in #51 incelemesi: hesap kapanırken gelen randevu talebi yalnız birim testlerde
deneniyordu; SQLite FOR UPDATE'i desteklemez. Bu test kilidin gerçekten çalıştığını gösterir.
Senaryo ve yardımcılar randevu motoru eşzamanlılık testlerinden alınır.
"""

import threading

import pytest
from fastapi import HTTPException
from sqlalchemy import select

from app.database import SessionLocal
from app.models import MentorAvailabilitySlot, User
from app.models.appointment import Appointment
from app.schemas.appointment import AppointmentCreate
from app.routers.auth import change_password, delete_account, update_current_user
from app.schemas.auth import ChangePasswordRequest, DeleteAccountRequest, UpdateProfileRequest
from app.security.password import hash_password, verify_password
from app.services.account import close_account
from app.services.appointment import create_appointment, transition
from test_appointments_postgres import (  # noqa: F401  (world: fixture)
    REPEATS,
    run_concurrently,
    wait_for_lock_wait,
    world,
)


def test_request_in_flight_while_mentor_closes_account_is_rejected(world):
    """Talep, mentörün slotunu kilitlemiş ve henüz commit etmemişken hesap kapatma başlar.

    Kapatma slot kilidini bekler; talep commit edilince kapatma onu görmeli ve reddetmelidir.
    Aksi halde kapanan hesapta bekleyen bir randevu kalırdı."""
    mentor = world.user("Mentor", mentor=True)
    mentee = world.user("Ogrenci")
    slot_id = world.slot(mentor, 0)

    holder = SessionLocal()
    holder.execute(
        select(MentorAvailabilitySlot.id).where(MentorAvailabilitySlot.id == slot_id).with_for_update()
    )
    request = Appointment(
        slot_id=slot_id, mentee_user_id=mentee, course_id=world.course.id, status="pending"
    )
    holder.add(request)
    holder.flush()

    finished = threading.Event()

    def closer():
        session = SessionLocal()
        try:
            close_account(session, session.get(User, mentor))
        finally:
            session.close()
            finished.set()

    thread = threading.Thread(target=closer)
    thread.start()
    wait_for_lock_wait(holder)
    assert not finished.is_set()  # kapatma, talebin tuttuğu slot kilidini bekliyor

    holder.commit()
    request_id = request.id
    holder.close()
    thread.join(timeout=30)

    assert finished.is_set()
    assert world.status_of(request_id) == "rejected"
    assert world.active_count(mentor) == 0


def test_request_in_flight_while_mentee_closes_account_is_not_created(world):
    """Tuğba'nın #51 incelemesi: öğrenci hesabı kapanırken bekleyen kendi talebi.

    Talep slotu kilitleyip kullanıcı kilidini beklerken kapatma kullanıcı satırını tutar. Kapatma
    talebi göremez (henüz yok); kilit bırakılınca talep, hesabın kapandığını yeniden kontrol edip
    401 ile düşmeli. Aksi halde kapanan öğrenci adına bekleyen bir randevu oluşurdu."""
    mentor = world.user("Mentor", mentor=True)
    mentee = world.user("Ogrenci")
    slot_id = world.slot(mentor, 0)

    closer = SessionLocal()
    closer.execute(select(User.id).where(User.id == mentee).with_for_update())

    outcome = {}
    finished = threading.Event()

    def requester():
        session = SessionLocal()
        try:
            user = session.get(User, mentee)  # kapatmadan önceki hali (deleted_at boş)
            create_appointment(
                session, user, AppointmentCreate(slot_id=slot_id, course_id=world.course.id)
            )
            outcome["result"] = "ok"
        except HTTPException as exc:
            session.rollback()
            outcome["result"] = exc.status_code
        finally:
            session.close()
            finished.set()

    thread = threading.Thread(target=requester)
    thread.start()
    wait_for_lock_wait(closer)
    assert not finished.is_set()  # talep, kapatmanın tuttuğu kullanıcı kilidini bekliyor

    close_account(closer, closer.get(User, mentee))
    closer.close()
    thread.join(timeout=30)

    assert finished.is_set()
    assert outcome["result"] == 401
    assert world.active_count(mentee) == 0
    assert world.active_count(mentor) == 0


@pytest.mark.parametrize("action", ["approve", "reject"])
def test_mentor_response_while_mentee_closes_account_does_not_deadlock(world, action):
    """Tuğba'nın #51 incelemesi: kilit sırası. Randevu geçişi slot, kullanıcılar (kimlik sırası),
    sonra randevu satırını kilitler; hesap kapatma da kullanıcıları randevudan önce kilitlemelidir.

    Kapatmanın aldığı kullanıcı kilitleri elle tutulur (iki taraf, kimlik sırasıyla). Mentör yanıtı
    başlar ve bekler. Randevu satırını önce kilitleyen eski sıra, kapatma o satıra uzandığında
    PostgreSQL deadlock'u üretirdi. Doğru sırada kapatma sorunsuz biter, bekleyen işlem randevunun
    artık bekleyen durumda olmadığını görüp 409 alır."""
    mentor = world.user("Mentor", mentor=True)
    mentee = world.user("Ogrenci")
    slot_id = world.slot(mentor, 0)
    appointment_id = world.pending(slot_id, mentee)

    closer = SessionLocal()
    for user_id in sorted((mentor, mentee)):
        closer.execute(select(User.id).where(User.id == user_id).with_for_update())

    outcome = {}
    finished = threading.Event()

    def responder():
        session = SessionLocal()
        try:
            transition(session, session.get(User, mentor), appointment_id, action)
            outcome["result"] = "ok"
        except HTTPException as exc:
            session.rollback()
            outcome["result"] = exc.status_code
        except Exception as exc:  # deadlock vb. beklenmeyen hatalar testi düşürsün
            session.rollback()
            outcome["result"] = repr(exc)
        finally:
            session.close()
            finished.set()

    thread = threading.Thread(target=responder)
    thread.start()
    wait_for_lock_wait(closer)
    assert not finished.is_set()  # yanıt, kapatmanın tuttuğu kullanıcı kilidini bekliyor

    try:
        close_account(closer, closer.get(User, mentee))  # deadlock olursa burada patlar
    finally:
        closer.close()
    thread.join(timeout=30)

    assert finished.is_set()
    assert outcome["result"] == 409
    assert world.status_of(appointment_id) == "cancelled"
    assert world.active_count(mentor) == 0


@pytest.mark.parametrize("closer_is_mentor", [False, True])
@pytest.mark.parametrize("action", ["approve", "reject"])
@pytest.mark.parametrize("attempt", range(REPEATS))
def test_concurrent_close_and_mentor_response_never_deadlock(world, attempt, action, closer_is_mentor):
    """Aynı randevu için hesap kapatma ve mentör yanıtı aynı anda başlar (iki yönde, 5 tekrar).

    Hangisi önce kilidi alırsa alsın ikisi de hatasız bitmeli; randevu sonunda aktif kalmamalı."""
    mentor = world.user("Mentor", mentor=True)
    mentee = world.user("Ogrenci")
    appointment_id = world.pending(world.slot(mentor, 0), mentee)
    closing_id = mentor if closer_is_mentor else mentee

    def close(session):
        close_account(session, session.get(User, closing_id))

    def respond(session):
        transition(session, session.get(User, mentor), appointment_id, action)

    results = run_concurrently(close, respond)

    assert results[0] == "ok"  # kapatma hiçbir zaman deadlock veya başka hata almamalı
    assert results[1] in ("ok", 404, 409), results[1]
    assert world.active_count(mentor) == 0
    assert world.active_count(mentee) == 0


@pytest.mark.parametrize("attempt", range(REPEATS))
def test_both_parties_closing_accounts_at_the_same_time_never_deadlock(world, attempt):
    """Tuğba'nın #51 incelemesinden kalan risk: iki taraf aynı anda hesabını kapatır.

    Her kapatma karşı tarafa bildirim yazar; bildirim karşı tarafın kullanıcı satırında paylaşımlı
    kilit ister. Kullanıcı satırları kimlik sırasıyla kilitlendiği için ikisi de hatasız bitmeli.
    İki yönde de randevu vardır (A mentör B öğrenci, B mentör A öğrenci)."""
    a = world.user("A", mentor=True)
    b = world.user("B", mentor=True)
    world.pending(world.slot(a, 0), b)
    world.pending(world.slot(b, 300), a)

    def close(user_id):
        def action(session):
            close_account(session, session.get(User, user_id))
        return action

    results = run_concurrently(close(a), close(b))

    assert results == ["ok", "ok"], results
    assert world.active_count(a) == 0
    assert world.active_count(b) == 0


@pytest.mark.parametrize("action", ["approve", "reject"])
def test_request_committed_after_party_read_does_not_deadlock_with_mentor_response(
    world, monkeypatch, action
):
    """Tuğba'nın #51 incelemesi: kapatma karşı tarafları okuduktan sonra, kullanıcı kilitlerini
    almadan önce yeni bir talep commit edilir; ardından aynı randevuda mentör yanıtı başlar.

    Kapatma o ana kadar randevuyu bilmediği için mentörün satırı kümesinde yoktur. Mentörün kimliği
    kapatılan öğrencinin kimliğinden küçüktür. Sonradan sırasız kilitlemek burada deadlock üretirdi;
    kümenin genişleyip baştan, kimlik sırasıyla denenmesi gerekir."""
    import app.services.account as account_module

    mentor = world.user("Mentor", mentor=True)  # kimliği öğrencininkinden küçük
    mentee = world.user("Ogrenci")
    assert mentor < mentee
    slot_id = world.slot(mentor, 0)

    real_lock_users = account_module._lock_users
    calls = {"n": 0}
    outcome = {}
    threads = []

    def responder(appointment_id):
        session = SessionLocal()
        try:
            transition(session, session.get(User, mentor), appointment_id, action)
            outcome["result"] = "ok"
        except HTTPException as exc:
            session.rollback()
            outcome["result"] = exc.status_code
        except Exception as exc:  # deadlock vb. beklenmeyen hatalar testi düşürsün
            session.rollback()
            outcome["result"] = repr(exc)
        finally:
            session.close()

    def hooked(db, *user_ids):
        calls["n"] += 1
        if calls["n"] == 1:
            # party_rows okundu (randevu yok); kullanıcı kilitleri henüz alınmadı: talep commit olur.
            other = SessionLocal()
            try:
                created = create_appointment(
                    other,
                    other.get(User, mentee),
                    AppointmentCreate(slot_id=slot_id, course_id=world.course.id),
                )
            finally:
                other.close()
            real_lock_users(db, *user_ids)  # kapatma öğrencinin satırını alır
            thread = threading.Thread(target=responder, args=(created.id,))
            thread.start()  # mentör yanıtı slotu ve mentörü alır, öğrenci satırını bekler
            threads.append(thread)
            wait_for_lock_wait(db)
            return
        real_lock_users(db, *user_ids)

    monkeypatch.setattr(account_module, "_lock_users", hooked)

    closer = SessionLocal()
    try:
        close_account(closer, closer.get(User, mentee))  # deadlock olursa burada patlar
    finally:
        closer.close()
    for thread in threads:
        thread.join(timeout=30)

    assert calls["n"] >= 2  # küme genişledi, kilitler baştan alındı
    assert outcome["result"] in ("ok", 409), outcome["result"]
    assert world.active_count(mentor) == 0
    assert world.active_count(mentee) == 0


def _profile_update_in_flight_while_account_closes(world, update, password=None):
    """Kullanıcı okunmuş (hesap aktif) ve güncelleme kapatmanın tuttuğu kilidi beklerken kapatma
    commit eder. Güncelleme 401 almalı ve anonim ad ezilmemelidir."""
    mentee = world.user("Ogrenci")
    if password is not None:
        setup = SessionLocal()
        setup.get(User, mentee).password_hash = hash_password(password)
        setup.commit()
        setup.close()

    closer = SessionLocal()
    closer.execute(select(User.id).where(User.id == mentee).with_for_update())

    outcome = {}
    finished = threading.Event()
    user_read = threading.Event()

    def updater():
        session = SessionLocal()
        try:
            user = session.get(User, mentee)  # kapatmadan önceki hali (deleted_at boş)
            user_read.set()
            update(session, user)
            outcome["result"] = "ok"
        except HTTPException as exc:
            session.rollback()
            outcome["result"] = exc.status_code
        finally:
            session.close()
            finished.set()

    thread = threading.Thread(target=updater)
    thread.start()
    # Eski (aktif) kullanıcı nesnesi bellekteyken kapatma commit etmeli; thread okumadan
    # kapatmanın bitmesi testi anlamsız kılardı (Tuğba'nın #51 incelemesi).
    assert user_read.wait(timeout=10)
    wait_for_lock_wait(closer)
    assert not finished.is_set()  # güncelleme, kapatmanın tuttuğu kullanıcı kilidini bekliyor

    close_account(closer, closer.get(User, mentee))
    closer.close()
    thread.join(timeout=30)

    assert finished.is_set()
    assert outcome["result"] == 401
    check = SessionLocal()
    try:
        user = check.get(User, mentee)
        assert user.full_name == "Silinmiş kullanıcı"
        assert user.deleted_at is not None
        return user.password_hash
    finally:
        check.close()


def test_profile_update_in_flight_while_account_closes_is_rejected(world):
    """Tuğba'nın #51 incelemesi: PATCH /auth/me kullanıcıyı okuduktan sonra hesap kapatılıp
    anonimleştirilirse eski kişisel ad geri yazılmamalı."""
    _profile_update_in_flight_while_account_closes(
        world,
        lambda session, user: update_current_user(
            UpdateProfileRequest(full_name="Eski Kisisel Ad"), user, session
        ),
    )


def test_password_change_in_flight_while_account_closes_is_rejected(world):
    """Aynı yarış parola değiştirmede: kapatmanın yazdığı rastgele parola özeti ezilmemeli."""
    closed_hash = _profile_update_in_flight_while_account_closes(
        world,
        lambda session, user: change_password(
            ChangePasswordRequest(current_password="EskiParola123!", new_password="YeniParola456!"),
            user,
            session,
        ),
        password="EskiParola123!",
    )
    assert not verify_password("YeniParola456!", closed_hash)
    assert not verify_password("EskiParola123!", closed_hash)


def test_concurrent_password_changes_with_same_old_password_only_one_succeeds(world):
    """Tuğba'nın #51 incelemesi: iki istek aynı eski parola özetini kilitten önce okur. Kilit
    parola doğrulamasından önce alındığı için ikincisi birincinin yazdığı güncel özetle
    doğrulanır ve 400 alır; eski parolayla ikinci bir değişiklik geçemez."""
    user_id = world.user("Ogrenci")
    setup = SessionLocal()
    setup.get(User, user_id).password_hash = hash_password("EskiParola123!")
    setup.commit()
    setup.close()

    both_read = threading.Barrier(2)

    def change(new_password):
        def action(session):
            user = session.get(User, user_id)  # ikisi de eski özeti okur
            both_read.wait(timeout=10)
            change_password(
                ChangePasswordRequest(current_password="EskiParola123!", new_password=new_password),
                user,
                session,
            )

        return action

    results = run_concurrently(change("YeniParolaBir1!"), change("YeniParolaIki2!"))

    assert sorted(results, key=str) == [400, "ok"], results
    check = SessionLocal()
    try:
        stored = check.get(User, user_id).password_hash
    finally:
        check.close()
    winner = "YeniParolaBir1!" if results[0] == "ok" else "YeniParolaIki2!"
    assert verify_password(winner, stored)
    assert not verify_password("EskiParola123!", stored)


def test_account_close_after_concurrent_password_change_is_rejected(world):
    """Tuğba'nın #51 incelemesi: kapatma parolayı kilitten önce doğrular. Kullanıcıyı okuyup
    eski parolayı doğruladıktan sonra kilidi beklerken başka bir istek parolayı değiştirip
    commit ederse, kapatma eski parolayla geçmemeli (kilitten sonra yeniden doğrulanır)."""
    user_id = world.user("Ogrenci")
    setup = SessionLocal()
    setup.get(User, user_id).password_hash = hash_password("EskiParola123!")
    setup.commit()
    setup.close()

    changer = SessionLocal()  # parola değişikliğini yazıp commit etmeden kullanıcı kilidini tutar
    locked = changer.execute(
        select(User).where(User.id == user_id).with_for_update()
    ).scalar_one()
    locked.password_hash = hash_password("YeniParola456!")
    changer.flush()

    outcome = {}
    finished = threading.Event()
    user_read = threading.Event()

    def closer():
        session = SessionLocal()
        try:
            user = session.get(User, user_id)  # eski özet bellekte
            user_read.set()
            delete_account(DeleteAccountRequest(password="EskiParola123!"), user, session)
            outcome["result"] = "ok"
        except HTTPException as exc:
            session.rollback()
            outcome["result"] = exc.status_code
        finally:
            session.close()
            finished.set()

    thread = threading.Thread(target=closer)
    thread.start()
    assert user_read.wait(timeout=10)
    wait_for_lock_wait(changer)
    assert not finished.is_set()  # kapatma kullanıcı kilidini bekliyor

    changer.commit()
    changer.close()
    thread.join(timeout=30)

    assert finished.is_set()
    assert outcome["result"] == 400
    check = SessionLocal()
    try:
        user = check.get(User, user_id)
        assert user.deleted_at is None
        assert verify_password("YeniParola456!", user.password_hash)
    finally:
        check.close()
