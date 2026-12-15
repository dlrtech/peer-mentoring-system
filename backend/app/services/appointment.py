"""Randevu motoru (Faz 4, docs/api-contract.md §18). Sorumlu: Yusuf.

Durum geçişleri, çakışma kontrolü, eşzamanlılık kilitleri ve bildirim oluşturma.
"Bu işlem yapılabilir mi" kuralı yalnızca _rejection() içinde yazılıdır; hem
allowed_actions listesi hem de PATCH uç noktaları onu kullanır.
"""

from datetime import datetime, timedelta, timezone

from fastapi import HTTPException, status
from sqlalchemy import and_, exists, or_, select
from sqlalchemy.exc import IntegrityError
from sqlalchemy.orm import Session, selectinload

from app.models.appointment import Appointment
from app.models.mentor import MentorProfile
from app.models.mentor_availability_slot import MentorAvailabilitySlot
from app.models.mentor_course import MentorCourse
from app.models.user import User
from app.models.user_block import UserBlock
from app.schemas.appointment import (
    AppointmentCreate,
    AppointmentListResponse,
    AppointmentResponse,
    CourseSummary,
    MentorSummary,
    SlotSummary,
    UserSummary,
)
from app.services.block import blocked_by_viewer, ensure_not_blocked, is_blocked_between
from app.services.notification import add_notification

ACTIVE_STATUSES = ("pending", "approved")
# Bu durumlardaki randevu slotu kapatır (partial unique index ile aynı küme).
SLOT_TAKEN_STATUSES = ("pending", "approved", "completed")
ALL_STATUSES = ("pending", "approved", "rejected", "cancelled", "completed")
TRANSITION_ACTIONS = ("approve", "reject", "cancel", "complete")
# allowed_actions'ta listelenen işlemler: durum geçişleri, mesaj gönderme (§19) ve
# değerlendirme (Faz 5). Değerlendirme kaydını Hilal'in uç noktası yazar; kuralı burada
# tek yerde durur: hem allowed_actions hem load_reviewable() _rejection() üzerinden okur.
LISTED_ACTIONS = TRANSITION_ACTIONS + ("message", "review")
# Taraflar arasında engel varken yapılamayan işlemler (#43: onay yeni bir taahhüttür).
BLOCKABLE_ACTIONS = ("approve", "message")
MENTOR_ONLY_ACTIONS = ("approve", "reject", "complete")
MENTEE_ONLY_ACTIONS = ("review",)
VALID_FROM = {
    "approve": ("pending",),
    "reject": ("pending",),
    "cancel": ("pending", "approved"),
    "complete": ("approved",),
    # Faz 5 kararı: mesajlaşma yalnız onaylı randevuda açık; kapanmışta eski mesajlar okunur.
    "message": ("approved",),
    # `approved` yalnız istisna içindir (bkz. _review_problem).
    "review": ("completed", "approved"),
}
WRONG_STATE = "Randevu bu işlem için uygun durumda değil."
NOT_REVIEWABLE = "Yalnızca tamamlanmış randevu değerlendirilebilir."
# Mentör onaylı randevuyu "tamamlandı" yapmazsa öğrenci bu süreden sonra mentörü beklemeden
# değerlendirebilir (Mert'in #65 incelemesi; Hilal ve Tuğba onayladı). Durum değişmez.
REVIEW_GRACE_PERIOD = timedelta(hours=24)
ALREADY_REVIEWED = "Bu randevu zaten değerlendirildi."
MENTEE_ONLY = "Değerlendirmeyi yalnızca randevunun öğrencisi yapabilir."
STATE_ERRORS = {
    "message": "Mesajlaşma yalnızca onaylanmış randevularda açıktır.",
    "review": NOT_REVIEWABLE,
}

NOT_FOUND = "Randevu bulunamadı."


def utcnow() -> datetime:
    return datetime.now(timezone.utc)


def as_utc(value: datetime | None) -> datetime | None:
    """SQLite saat dilimini saklamaz; saat dilimsiz değerler UTC kabul edilir."""
    if value is None:
        return None
    if value.tzinfo is None:
        return value.replace(tzinfo=timezone.utc)
    return value.astimezone(timezone.utc)


def _error(code: int, detail: str) -> HTTPException:
    return HTTPException(status_code=code, detail=detail)


# --- Okuma yardımcıları -------------------------------------------------------


def _with_relations(statement):
    return statement.options(
        selectinload(Appointment.slot)
        .selectinload(MentorAvailabilitySlot.mentor)
        .selectinload(User.mentor_profile),
        selectinload(Appointment.mentee),
        selectinload(Appointment.course),
        selectinload(Appointment.review),  # "review" ve my_rating için; listede N+1 olmaz
    )


def _load(db: Session, appointment_id: int) -> Appointment | None:
    return db.scalar(
        _with_relations(select(Appointment).where(Appointment.id == appointment_id))
    )


def _role(appointment: Appointment, user_id: int) -> str | None:
    if appointment.slot.mentor_user_id == user_id:
        return "mentor"
    if appointment.mentee_user_id == user_id:
        return "mentee"
    return None


# --- Kural kontrolü (tek kaynak) -----------------------------------------------


def _role_problem(action: str, current: str, role: str) -> HTTPException | None:
    """Rol kuralları: kim hangi işlemi yapabilir (403)."""
    if action in MENTOR_ONLY_ACTIONS and role != "mentor":
        return _error(status.HTTP_403_FORBIDDEN, "Bu işlemi yalnızca mentör yapabilir.")
    if action in MENTEE_ONLY_ACTIONS and role != "mentee":
        return _error(status.HTTP_403_FORBIDDEN, MENTEE_ONLY)
    if action == "cancel" and current == "pending" and role == "mentor":
        return _error(
            status.HTTP_403_FORBIDDEN,
            "Bekleyen talebi mentör iptal edemez; reddedebilir.",
        )
    return None


def _time_problem(
    action: str, current: str, starts_at: datetime, ends_at: datetime, now: datetime
) -> HTTPException | None:
    """Zaman kuralları: başlangıçtan sonra onay/iptal yok, bitişten önce tamamlama yok (409)."""
    if action == "approve" and now >= starts_at:
        return _error(
            status.HTTP_409_CONFLICT, "Başlangıç saati geçmiş randevu onaylanamaz."
        )
    if action == "cancel" and current == "approved" and now >= starts_at:
        return _error(
            status.HTTP_409_CONFLICT, "Başlamış veya geçmiş randevu iptal edilemez."
        )
    if action == "complete" and now < ends_at:
        return _error(status.HTTP_409_CONFLICT, "Randevu bitmeden tamamlanamaz.")
    return None


def _approved_open_for_review(slot: MentorAvailabilitySlot, now: datetime) -> bool:
    """Tamamlanmamış onaylı randevu ne zaman değerlendirilebilir: randevu bittiyse ve ya
    mentör hesabını kapatmışsa (Berat'ın #51 notu) ya da bitişin üzerinden
    REVIEW_GRACE_PERIOD geçmişse (Mert'in #65 notu). Tamamlamayı yalnız mentör yapabildiği
    için aksi hâlde mentör değerlendirmeyi süresiz engelleyebilirdi."""
    ends_at = as_utc(slot.ends_at)
    if now < ends_at:
        return False
    return slot.mentor.deleted_at is not None or now >= ends_at + REVIEW_GRACE_PERIOD


def _review_problem(appointment: Appointment, now: datetime) -> HTTPException | None:
    """Değerlendirmeye özgü kurallar (409): randevu başına tek değerlendirme; `approved`
    randevu yalnız _approved_open_for_review() koşulunda."""
    if appointment.review is not None:
        return _error(status.HTTP_409_CONFLICT, ALREADY_REVIEWED)
    if appointment.status == "approved" and not _approved_open_for_review(appointment.slot, now):
        return _error(status.HTTP_409_CONFLICT, NOT_REVIEWABLE)
    return None


def _rejection(
    action: str, appointment: Appointment, role: str, now: datetime
) -> HTTPException | None:
    """İşlem yapılamıyorsa nedenini döner, yapılabiliyorsa None.
    Sıra: rol (403) → durum geçişi (409) → zaman (409)."""
    current = appointment.status
    problem = _role_problem(action, current, role)
    if problem is None and current not in VALID_FROM[action]:
        problem = _error(status.HTTP_409_CONFLICT, STATE_ERRORS.get(action, WRONG_STATE))
    if problem is None and action == "review":
        problem = _review_problem(appointment, now)
    return problem or _time_problem(
        action,
        current,
        as_utc(appointment.slot.starts_at),
        as_utc(appointment.slot.ends_at),
        now,
    )


def allowed_actions(
    appointment: Appointment, role: str, now: datetime, blocked: bool = False
) -> list[str]:
    """`blocked`: taraflardan biri diğerini engellemiş mi. Engel varken onay ve mesaj
    gönderme gizlenir; uç noktalar da aynı durumda 403 döner (ensure_not_blocked)."""
    return [
        action
        for action in LISTED_ACTIONS
        if not (blocked and action in BLOCKABLE_ACTIONS)
        and _rejection(action, appointment, role, now) is None
    ]


def counterpart_id(appointment: Appointment, user_id: int) -> int:
    """Randevunun karşı tarafı (kullanıcının taraf olduğu varsayılır)."""
    mentor_id = appointment.slot.mentor_user_id
    return appointment.mentee_user_id if user_id == mentor_id else mentor_id


def _blocked_counterparts(db: Session, user_id: int, appointments: list[Appointment]) -> set[int]:
    """Listedeki randevuların karşı taraflarından, kullanıcıyla arasında (iki yönden biri)
    engel olanlar. Tek sorgu: listede randevu başına ayrı sorgu (N+1) atılmaz."""
    others = {counterpart_id(item, user_id) for item in appointments}
    if not others:
        return set()
    rows = db.execute(
        select(UserBlock.blocker_user_id, UserBlock.blocked_user_id).where(
            or_(
                and_(UserBlock.blocker_user_id == user_id, UserBlock.blocked_user_id.in_(others)),
                and_(UserBlock.blocked_user_id == user_id, UserBlock.blocker_user_id.in_(others)),
            )
        )
    ).all()
    return {blocked if blocker == user_id else blocker for blocker, blocked in rows}


def _is_blocked_with_counterpart(db: Session, appointment: Appointment, user_id: int) -> bool:
    return is_blocked_between(db, user_id, counterpart_id(appointment, user_id))


# --- Yanıt ---------------------------------------------------------------------


def _my_rating(appointment: Appointment, role: str) -> int | None:
    """Öğrencinin bu randevuya verdiği puan; mentör veya değerlendirilmemiş randevu için None."""
    if role != "mentee" or appointment.review is None:
        return None
    return appointment.review.rating


def to_response(
    appointment: Appointment,
    user_id: int,
    now: datetime | None = None,
    blocked: bool = False,
) -> AppointmentResponse:
    now = now or utcnow()
    role = _role(appointment, user_id)
    slot = appointment.slot
    return AppointmentResponse(
        id=appointment.id,
        status=appointment.status,
        request_note=appointment.request_note,
        slot=SlotSummary(
            id=slot.id, starts_at=as_utc(slot.starts_at), ends_at=as_utc(slot.ends_at)
        ),
        course=CourseSummary.model_validate(appointment.course),
        mentor=MentorSummary(
            id=slot.mentor.id,
            full_name=slot.mentor.full_name,
            mentor_id=slot.mentor.mentor_profile.id if slot.mentor.mentor_profile else None,
        ),
        mentee=UserSummary(
            id=appointment.mentee.id, full_name=appointment.mentee.full_name
        ),
        my_role=role,
        allowed_actions=allowed_actions(appointment, role, now, blocked),
        my_rating=_my_rating(appointment, role),
        created_at=as_utc(appointment.created_at),
        updated_at=as_utc(appointment.updated_at),
        responded_at=as_utc(appointment.responded_at),
        cancelled_at=as_utc(appointment.cancelled_at),
        cancelled_by_user_id=appointment.cancelled_by_user_id,
        completed_at=as_utc(appointment.completed_at),
    )


# --- Çakışma ve kilit -----------------------------------------------------------


def _lock_users(db: Session, *user_ids: int) -> None:
    """Kilitler kullanıcı kimliği sırasıyla alınır (kilitlenme/deadlock önlemi).
    SQLite FOR UPDATE desteklemez; orada bu sorgular kilitsiz çalışır."""
    for user_id in sorted(set(user_ids)):
        db.execute(select(User.id).where(User.id == user_id).with_for_update())


def _ensure_requester_active(db: Session, user: User) -> None:
    """Kullanıcı kilidi alındıktan sonra çağrılır: hesap bu sırada kapatılmış veya
    doğrulaması kaldırılmışsa randevu açılmaz. Kapatma kilidi bırakınca bekleyen talep
    devam eder ve kapanmış hesap adına yeni randevu oluştururdu."""
    db.refresh(user)
    if user.deleted_at is not None:
        raise _error(status.HTTP_401_UNAUTHORIZED, "Geçersiz veya eksik kimlik bilgisi.")
    if not user.is_verified:
        raise _error(status.HTTP_403_FORBIDDEN, "E-posta adresi doğrulanmamış.")


def _has_conflict(
    db: Session,
    user_id: int,
    starts_at: datetime,
    ends_at: datetime,
    exclude_appointment_id: int | None = None,
) -> bool:
    """Kullanıcının, rolü fark etmeksizin, aralıkla çakışan aktif randevusu var mı?
    Uç uca aralıklar çakışma sayılmaz."""
    statement = (
        select(Appointment.id)
        .join(Appointment.slot)
        .where(
            Appointment.status.in_(ACTIVE_STATUSES),
            or_(
                Appointment.mentee_user_id == user_id,
                MentorAvailabilitySlot.mentor_user_id == user_id,
            ),
            MentorAvailabilitySlot.starts_at < ends_at,
            MentorAvailabilitySlot.ends_at > starts_at,
        )
        .limit(1)
    )
    if exclude_appointment_id is not None:
        statement = statement.where(Appointment.id != exclude_appointment_id)
    return db.scalar(statement) is not None


# --- Talep ---------------------------------------------------------------------


def _ensure_not_started(slot: MentorAvailabilitySlot, now: datetime) -> None:
    if as_utc(slot.starts_at) <= now:
        raise _error(
            status.HTTP_409_CONFLICT,
            "Başlangıç saati geçmiş bir aralığa randevu talep edilemez.",
        )


def _bookable_slot(
    db: Session, user: User, slot_id: int, now: datetime
) -> tuple[MentorAvailabilitySlot, MentorProfile]:
    """Slotu kilitleyerek yükler; var, aktif, doğrulanmış bir mentöre ait, kullanıcının
    kendisine ait değil ve başlamamış olmalı."""
    slot = db.scalar(
        select(MentorAvailabilitySlot)
        .where(MentorAvailabilitySlot.id == slot_id)
        .with_for_update()
    )
    if slot is None or not slot.is_active:
        raise _error(status.HTTP_404_NOT_FOUND, "Uygunluk aralığı bulunamadı.")

    mentor = db.get(User, slot.mentor_user_id)
    profile = db.scalar(
        select(MentorProfile).where(MentorProfile.user_id == slot.mentor_user_id)
    )
    if mentor is None or not mentor.is_verified or profile is None:
        raise _error(status.HTTP_404_NOT_FOUND, "Uygunluk aralığı bulunamadı.")

    if slot.mentor_user_id == user.id:
        raise _error(
            status.HTTP_409_CONFLICT,
            "Kendi uygunluk aralığınıza randevu talep edemezsiniz.",
        )

    _ensure_not_started(slot, now)
    return slot, profile


def _ensure_course_taught(db: Session, profile: MentorProfile, course_id: int) -> None:
    teaches_course = db.scalar(
        select(MentorCourse.id).where(
            MentorCourse.mentor_id == profile.id,
            MentorCourse.course_id == course_id,
        )
    )
    if teaches_course is None:
        raise _error(
            status.HTTP_409_CONFLICT, "Seçilen ders bu mentörün dersleri arasında değil."
        )


def _ensure_slot_available(
    db: Session, user: User, slot: MentorAvailabilitySlot
) -> None:
    """Kilitler alındıktan sonra çağrılır: slot dolu mu, iki tarafın çakışan aktif
    randevusu var mı?"""
    slot_taken = db.scalar(
        select(Appointment.id).where(
            Appointment.slot_id == slot.id,
            Appointment.status.in_(SLOT_TAKEN_STATUSES),
        )
    )
    if slot_taken is not None:
        raise _error(status.HTTP_409_CONFLICT, "Bu uygunluk aralığı dolu.")

    if _has_conflict(db, user.id, slot.starts_at, slot.ends_at):
        raise _error(
            status.HTTP_409_CONFLICT, "Bu saatte başka bir aktif randevunuz var."
        )
    if _has_conflict(db, slot.mentor_user_id, slot.starts_at, slot.ends_at):
        raise _error(
            status.HTTP_409_CONFLICT,
            "Mentörün bu saatte başka bir aktif randevusu var.",
        )


def create_appointment(
    db: Session, user: User, data: AppointmentCreate
) -> AppointmentResponse:
    slot, profile = _bookable_slot(db, user, data.slot_id, utcnow())
    _ensure_course_taught(db, profile, data.course_id)

    _lock_users(db, user.id, slot.mentor_user_id)
    # Kilit beklenirken talep eden hesap kapatılmış olabilir (Tuğba'nın #51 incelemesi);
    # `user` nesnesi kilitten önce okunduğu için güncel hali DB'den yenilenir.
    _ensure_requester_active(db, user)
    # Kilit beklenirken slot başlamış veya taraflardan biri engellemiş olabilir: kilitten sonra kontrol edilir.
    _ensure_not_started(slot, utcnow())
    ensure_not_blocked(db, user.id, slot.mentor_user_id)
    _ensure_slot_available(db, user, slot)

    appointment = Appointment(
        slot_id=slot.id,
        mentee_user_id=user.id,
        course_id=data.course_id,
        status="pending",
        request_note=data.request_note,
    )
    db.add(appointment)

    try:
        db.flush()
        add_notification(
            db,
            recipient_user_id=slot.mentor_user_id,
            actor=user,
            appointment_id=appointment.id,
            notification_type="appointment_requested",
            message=f"{user.full_name} size randevu talebi gönderdi.",
        )
        db.commit()
    except IntegrityError:
        # Aynı slota eşzamanlı ikinci talep: partial unique index yakalar (son savunma).
        db.rollback()
        raise _error(status.HTTP_409_CONFLICT, "Bu uygunluk aralığı dolu.")

    return to_response(_load(db, appointment.id), user.id)


# --- Okuma ---------------------------------------------------------------------


def get_appointment(
    db: Session, user: User, appointment_id: int
) -> AppointmentResponse:
    appointment = _load(db, appointment_id)
    if appointment is None or _role(appointment, user.id) is None:
        raise _error(status.HTTP_404_NOT_FOUND, NOT_FOUND)
    return to_response(
        appointment, user.id, blocked=_is_blocked_with_counterpart(db, appointment, user.id)
    )


def parse_statuses(raw: str | None) -> list[str]:
    if raw is None or not raw.strip():
        return []
    statuses = [item.strip() for item in raw.split(",") if item.strip()]
    invalid = [item for item in statuses if item not in ALL_STATUSES]
    if invalid:
        raise _error(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "Geçersiz randevu durumu: " + ", ".join(invalid),
        )
    return statuses


def parse_instant(value: datetime | None) -> datetime | None:
    """Liste filtrelerindeki tarihler (`starts_from`, `ends_after`) saat dilimli olmalıdır
    (17. bölümdeki tarih kuralıyla aynı)."""
    if value is None:
        return None
    if value.tzinfo is None:
        raise _error(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "Tarihler saat dilimi bilgisi içermelidir.",
        )
    return as_utc(value)


def _time_filters(starts_from: datetime | None, ends_after: datetime | None) -> list:
    """Ana sayfa özeti gibi ekranlar için (#50): `starts_from` başlamamış randevuları,
    `ends_after` henüz bitmemiş (devam eden dahil) randevuları seçer."""
    conditions = []
    if starts_from is not None:
        conditions.append(MentorAvailabilitySlot.starts_at >= starts_from)
    if ends_after is not None:
        conditions.append(MentorAvailabilitySlot.ends_at > ends_after)
    return conditions


def list_appointments(
    db: Session,
    user: User,
    role: str,
    statuses: list[str],
    limit: int,
    offset: int,
    starts_from: datetime | None = None,
    ends_after: datetime | None = None,
) -> AppointmentListResponse:
    statement = select(Appointment).join(Appointment.slot)

    if role == "mentor":
        statement = statement.where(MentorAvailabilitySlot.mentor_user_id == user.id)
    elif role == "mentee":
        statement = statement.where(Appointment.mentee_user_id == user.id)
    else:
        statement = statement.where(
            or_(
                MentorAvailabilitySlot.mentor_user_id == user.id,
                Appointment.mentee_user_id == user.id,
            )
        )

    if statuses:
        statement = statement.where(Appointment.status.in_(statuses))
    statement = statement.where(*_time_filters(starts_from, ends_after))

    statement = (
        _with_relations(statement)
        .order_by(MentorAvailabilitySlot.starts_at.asc(), Appointment.id.asc())
        .offset(offset)
        .limit(limit + 1)
    )
    rows = db.scalars(statement).all()
    now = utcnow()
    blocked = _blocked_counterparts(db, user.id, rows[:limit])

    def item_blocked(item: Appointment) -> bool:
        return counterpart_id(item, user.id) in blocked

    return AppointmentListResponse(
        items=[
            to_response(item, user.id, now, item_blocked(item)) for item in rows[:limit]
        ],
        limit=limit,
        offset=offset,
        has_more=len(rows) > limit,
    )


# --- Durum geçişleri -------------------------------------------------------------


# İşlem → (yeni durum, zaman alanı, işlemi yapan alanı, bildirim türü, bildirim metni)
TRANSITION_EFFECTS = {
    "approve": ("approved", "responded_at", None,
                "appointment_approved", "randevu talebinizi onayladı."),
    "reject": ("rejected", "responded_at", None,
               "appointment_rejected", "randevu talebinizi reddetti."),
    "cancel": ("cancelled", "cancelled_at", "cancelled_by_user_id",
               "appointment_cancelled", "randevuyu iptal etti."),
    "complete": ("completed", "completed_at", "completed_by_user_id",
                 "appointment_completed", "randevuyu tamamlandı olarak işaretledi."),
}


def _load_as_party(
    db: Session, user: User, appointment_id: int
) -> tuple[Appointment, str]:
    """Randevuyu kilitleyerek yükler. Yoksa ya da kullanıcı taraf değilse 404.

    Kilit sırası her yerde aynıdır: slot, sonra iki kullanıcı (kimlik sırasıyla), sonra randevu
    (create_appointment ve close_account ile aynı). Randevu satırını önce kilitleyen bir geçiş,
    kullanıcı satırını önce kilitleyen hesap kapatma ile PostgreSQL'de kilitlenir (deadlock).
    Tuğba'nın #51 incelemesi. Randevunun slotu ve öğrencisi değişmez; bu yüzden taraflar
    kilitsiz okunabilir, rol ve durum kilitlerden sonra yeniden okunan satırdan belirlenir."""
    parties = db.execute(
        select(
            Appointment.slot_id,
            Appointment.mentee_user_id,
            MentorAvailabilitySlot.mentor_user_id,
        )
        .join(Appointment.slot)
        .where(Appointment.id == appointment_id)
    ).first()
    if parties is None or user.id not in (parties.mentee_user_id, parties.mentor_user_id):
        raise _error(status.HTTP_404_NOT_FOUND, NOT_FOUND)

    db.execute(
        select(MentorAvailabilitySlot.id)
        .where(MentorAvailabilitySlot.id == parties.slot_id)
        .with_for_update()
    )
    _lock_users(db, parties.mentor_user_id, parties.mentee_user_id)

    appointment = db.scalar(
        _with_relations(
            select(Appointment).where(Appointment.id == appointment_id)
        )
        .with_for_update(of=Appointment)
        .execution_options(populate_existing=True)
    )
    role = _role(appointment, user.id) if appointment is not None else None
    if role is None:
        raise _error(status.HTTP_404_NOT_FOUND, NOT_FOUND)
    return appointment, role


def load_reviewable(db: Session, user: User, appointment_id: int) -> Appointment:
    """Değerlendirme uç noktasının (Hilal, POST /appointments/{id}/reviews) ortak kuralı.

    Randevuyu durum geçişleri ve hesap kapatmayla aynı kilit sırasında yükler (slot →
    kullanıcılar → randevu); kurallar kilitten sonraki güncel satırla denetlenir:
    404 randevu yok veya taraf değil, 401 öğrencinin hesabı kilit beklenirken kapatıldı,
    403 öğrenci değil, 409 değerlendirilemez durum veya zaten değerlendirilmiş.
    Dönen randevu kilitli kalır; çağıran değerlendirmeyi aynı transaction'da ekleyip commit
    eder. Eşzamanlı iki istek randevu satırında sıraya girer, ikincisi ALREADY_REVIEWED alır;
    UNIQUE kısıtı (`uq_appointment_reviews_appointment`) son savunmadır, çağıran
    IntegrityError'ı da 409'a çevirmelidir. Hesap kapatma öğrencinin yorumlarını kendi
    transaction'ında sildiği için hesap kilitten sonra yeniden kontrol edilir; aksi hâlde
    kapatmayla yarışan bir yorum silinmeden kalırdı (#58 koordinasyon notu). Mentör satırı
    da `_load_as_party`'deki `populate_existing` ile kilitten sonra yeniden okunur; kilit
    beklenirken mentör hesabını kapatırsa istisna güncel durumla değerlendirilir."""
    appointment, role = _load_as_party(db, user, appointment_id)
    _ensure_requester_active(db, user)
    problem = _rejection("review", appointment, role, utcnow())
    if problem is not None:
        raise problem
    return appointment


def _recheck_approval(db: Session, appointment: Appointment, role: str) -> datetime:
    """Kullanıcı kilitleri `_load_as_party`'de alınır; burada çakışma ve engel yeniden
    kontrol edilir. Kilit beklenirken randevu başlamış olabileceği için kurallar güncel
    saatle değerlendirilir."""
    slot = appointment.slot
    now = utcnow()
    problem = _rejection("approve", appointment, role, now)
    if problem is not None:
        raise problem
    # Bekleyen talep engellemeden sonra onaylanamaz: onay yeni bir taahhüttür (Yusuf, #43).
    ensure_not_blocked(db, appointment.mentee_user_id, slot.mentor_user_id)
    for party_id in (appointment.mentee_user_id, slot.mentor_user_id):
        if _has_conflict(db, party_id, slot.starts_at, slot.ends_at, appointment.id):
            raise _error(
                status.HTTP_409_CONFLICT,
                "Bu saatte taraflardan birinin başka bir aktif randevusu var.",
            )
    return now


def transition(
    db: Session, user: User, appointment_id: int, action: str
) -> AppointmentResponse:
    appointment, role = _load_as_party(db, user, appointment_id)

    now = utcnow()
    problem = _rejection(action, appointment, role, now)
    if problem is not None:
        raise problem
    if action == "approve":
        now = _recheck_approval(db, appointment, role)

    new_status, time_field, actor_field, notification_type, text = TRANSITION_EFFECTS[action]
    appointment.status = new_status
    setattr(appointment, time_field, now)
    if actor_field is not None:
        setattr(appointment, actor_field, user.id)

    other_party_id = (
        appointment.mentee_user_id if role == "mentor" else appointment.slot.mentor_user_id
    )
    add_notification(
        db,
        recipient_user_id=other_party_id,
        actor=user,
        appointment_id=appointment.id,
        notification_type=notification_type,
        message=f"{user.full_name} {text}",
    )
    db.commit()

    refreshed = _load(db, appointment.id)
    return to_response(
        refreshed, user.id, blocked=_is_blocked_with_counterpart(db, refreshed, user.id)
    )


# --- Boş slotlar ----------------------------------------------------------------


def free_slot_conditions(
    available_from: datetime | None = None, available_to: datetime | None = None
) -> list:
    """"Talep edilebilir slot" kuralı (§17 ve §18). Boş slot listesi ve arama saat
    filtresi aynı kuralı buradan kullanır: aktif, başlangıcı gelecekte, üzerinde
    pending/approved/completed randevu olmayan ve (verildiyse) aralığın tamamen
    içine düşen slot."""
    slot_taken = exists().where(
        and_(
            Appointment.slot_id == MentorAvailabilitySlot.id,
            Appointment.status.in_(SLOT_TAKEN_STATUSES),
        )
    )
    conditions = [
        MentorAvailabilitySlot.is_active.is_(True),
        MentorAvailabilitySlot.starts_at > utcnow(),
        ~slot_taken,
    ]
    if available_from is not None and available_to is not None:
        conditions += [
            MentorAvailabilitySlot.starts_at >= available_from,
            MentorAvailabilitySlot.ends_at <= available_to,
        ]
    return conditions


def list_available_slots(
    db: Session,
    mentor_profile_id: int,
    available_from: datetime | None,
    available_to: datetime | None,
    viewer_id: int,
) -> list[SlotSummary]:
    profile = db.get(MentorProfile, mentor_profile_id)
    mentor = db.get(User, profile.user_id) if profile is not None else None
    if profile is None or mentor is None or not mentor.is_verified:
        raise _error(status.HTTP_404_NOT_FOUND, "Mentör bulunamadı.")

    statement = select(MentorAvailabilitySlot).where(
        MentorAvailabilitySlot.mentor_user_id == profile.user_id,
        *free_slot_conditions(available_from, available_to),
        # Kendi engellediği mentörün boş saati yok sayılır (§21); aramada da görünmez.
        ~blocked_by_viewer(viewer_id, profile.user_id),
    )

    slots = db.scalars(statement.order_by(MentorAvailabilitySlot.starts_at.asc())).all()
    return [
        SlotSummary(id=s.id, starts_at=as_utc(s.starts_at), ends_at=as_utc(s.ends_at))
        for s in slots
    ]


def validate_time_range(
    available_from: datetime | None, available_to: datetime | None
) -> tuple[datetime | None, datetime | None]:
    """17. ve 18. bölümdeki ortak tarih aralığı kuralları."""
    if (available_from is None) != (available_to is None):
        raise _error(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "available_from ve available_to birlikte gönderilmelidir.",
        )
    if available_from is None:
        return None, None
    if available_from.tzinfo is None or available_to.tzinfo is None:
        raise _error(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "Tarihler saat dilimi bilgisi içermelidir.",
        )
    if available_to <= available_from:
        raise _error(
            status.HTTP_422_UNPROCESSABLE_CONTENT,
            "available_to, available_from değerinden sonra olmalıdır.",
        )
    return as_utc(available_from), as_utc(available_to)
