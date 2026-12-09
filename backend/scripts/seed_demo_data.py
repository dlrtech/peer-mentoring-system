"""Sunum (demo) verisi: mentör profilleri, dersler ve önümüzdeki günler için uygun saatler.

Kullanım (backend/ klasöründe, migration ve diğer seed komutlarından sonra):

    python -m scripts.seed_courses
    python -m scripts.seed_demo_users
    python -m scripts.seed_demo_data

- Ayşe Yılmaz'a (seed_demo_users) mentör profili verir; arama sonuçlarının dolu görünmesi için
  üç demo mentör daha ekler. Yeni hesaplar doğrulanmıştır ve parolaları DEMO_USER_PASSWORD'dür.
- Deniz Kaya'ya profil verilmez: sunumda "aynı hesapla hem mentor hem mentee" kuralını
  göstermek için profil canlı oluşturulabilir.
- Tekrar çalıştırılabilir: var olan hesap ve profile dokunulmaz; yalnızca eksik olanlar eklenir.
  Uygun saatler, aynı mentörün aktif bir saatiyle çakışmıyorsa eklenir.
- Saatler Türkiye saatine göre yarından başlayarak oluşturulur.
"""

import os
from datetime import datetime, time, timedelta
from zoneinfo import ZoneInfo

from dotenv import load_dotenv
from sqlalchemy import select

from app.database import SessionLocal
from app.models import Course, User
from app.models.mentor import MentorProfile
from app.models.mentor_availability_slot import MentorAvailabilitySlot
from app.models.mentor_course import MentorCourse
from app.security.password import hash_password

load_dotenv()

TURKEY = ZoneInfo("Europe/Istanbul")
SLOT_DAYS = 5

# hours: her gün için başlangıç saatleri (Türkiye saati); her aralık 1 saattir.
DEMO_MENTORS = [
    {
        "full_name": "Ayşe Yılmaz",
        "email": "dogrulanmis@ornek.edu.tr",
        "department": "Yazılım Mühendisliği",
        "bio": "Matematik I ve veri yapıları derslerinde yardımcı olabilirim. Hafta içi akşamları uygunum.",
        "courses": [("MAT101", "AA"), ("BYM202", "BA"), ("BYM201", None)],
        "hours": [18, 19],
    },
    {
        "full_name": "Zeynep Arslan",
        "email": "zeynep@ornek.edu.tr",
        "department": "Yazılım Mühendisliği",
        "bio": "Matematik ve ayrık matematik konularında soru çözümüyle destek veririm.",
        "courses": [("MAT101", "BA"), ("MAT102", "AA"), ("MAT205", "BB")],
        "hours": [10, 14],
    },
    {
        "full_name": "Can Demir",
        "email": "can@ornek.edu.tr",
        "department": "Bilgisayar Mühendisliği",
        "bio": "Programlama ve veritabanı derslerinde proje odaklı çalışmayı severim.",
        "courses": [("BYM101", "AA"), ("BYM102", "AA"), ("BYM301", "BA")],
        "hours": [16],
    },
    {
        "full_name": "Elif Şahin",
        "email": "elif@ornek.edu.tr",
        "department": "Elektrik-Elektronik Mühendisliği",
        "bio": "Fizik I-II ve lineer cebirde konu anlatımı yapabilirim.",
        "courses": [("FIZ101", "AA"), ("FIZ102", "BA"), ("MAT201", "CB")],
        "hours": [13],
    },
]


def demo_password():
    password = os.getenv("DEMO_USER_PASSWORD")
    if not password or not 8 <= len(password) <= 128:
        raise RuntimeError("DEMO_USER_PASSWORD must be between 8 and 128 characters.")
    return password


def get_or_create_user(db, mentor, password, counts):
    user = db.scalar(select(User).where(User.email == mentor["email"]))
    if user is not None:
        return user
    user = User(
        full_name=mentor["full_name"],
        email=mentor["email"],
        password_hash=hash_password(password),
        is_verified=True,
        is_admin=False,
    )
    db.add(user)
    db.flush()
    counts["users"] += 1
    return user


def ensure_profile(db, user, mentor, counts):
    if db.scalar(select(MentorProfile).where(MentorProfile.user_id == user.id)) is not None:
        return
    profile = MentorProfile(user_id=user.id, bio=mentor["bio"], department=mentor["department"])
    db.add(profile)
    db.flush()
    for code, grade in mentor["courses"]:
        course = db.scalar(select(Course).where(Course.code == code))
        if course is None:
            raise RuntimeError(f"Ders bulunamadı: {code}. Önce 'python -m scripts.seed_courses' çalıştırın.")
        db.add(MentorCourse(mentor_id=profile.id, course_id=course.id, letter_grade=grade))
    counts["profiles"] += 1


def slot_times(hours, now):
    """Yarından başlayarak SLOT_DAYS gün boyunca, verilen saatlerde 1 saatlik aralıklar (UTC'ye çevrilmiş)."""
    today = now.astimezone(TURKEY).date()
    for day in range(1, SLOT_DAYS + 1):
        date = today + timedelta(days=day)
        for hour in hours:
            starts = datetime.combine(date, time(hour), tzinfo=TURKEY)
            yield starts, starts + timedelta(hours=1)


def ensure_slots(db, user, hours, now, counts):
    for starts, ends in slot_times(hours, now):
        clash = db.scalar(
            select(MentorAvailabilitySlot.id).where(
                MentorAvailabilitySlot.mentor_user_id == user.id,
                MentorAvailabilitySlot.is_active.is_(True),
                MentorAvailabilitySlot.starts_at < ends,
                MentorAvailabilitySlot.ends_at > starts,
            )
        )
        if clash is not None:
            continue
        db.add(MentorAvailabilitySlot(mentor_user_id=user.id, starts_at=starts, ends_at=ends, is_active=True))
        counts["slots"] += 1


def seed_demo_data(db, password, now=None):
    """Demo verisini ekler; eklenen kayıt sayılarını döndürür. Commit çağırana aittir."""
    now = now or datetime.now(TURKEY)
    counts = {"users": 0, "profiles": 0, "slots": 0}
    for mentor in DEMO_MENTORS:
        user = get_or_create_user(db, mentor, password, counts)
        ensure_profile(db, user, mentor, counts)
        ensure_slots(db, user, mentor["hours"], now, counts)
    db.flush()
    return counts


def main():
    password = demo_password()
    db = SessionLocal()
    try:
        counts = seed_demo_data(db, password)
        db.commit()
    except Exception:
        db.rollback()
        raise
    finally:
        db.close()
    print(f"{counts['users']} demo mentör hesabı eklendi.")
    print(f"{counts['profiles']} mentör profili eklendi.")
    print(f"{counts['slots']} uygun saat eklendi.")


if __name__ == "__main__":
    main()
