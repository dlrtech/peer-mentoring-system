"""Mentör puan ortalaması (Faz 5). Sorumlu: Yusuf.

Ortalama, mentörün randevularına verilmiş bütün değerlendirmelerin aritmetik ortalamasıdır
(kapanmış öğrenci hesaplarının puanları da sayılır; yorumları silinse de puanları korunur,
#58). Mentör kimliği değerlendirmede saklanmaz: değerlendirme → randevu → slot → mentör.

Gizlilik (Mert'in #66 incelemesi; Tuğba önerdi, Dilara onayladı): ham ortalama ve sayı
birlikte verilirse mentör, kendi kartına bir seans önce ve sonra bakarak son öğrencinin
puanını tam hesaplayabilir. Bu yüzden:
- Değerlendirme sayısı MIN_REVIEWS_FOR_AVERAGE'tan azsa ortalama gösterilmez (NULL).
- Ortalama 0,5 adımlarına (yarım yıldız) yuvarlanır ve `min_rating` bu yuvarlanmış değere
  uygulanır; filtre ham değere uygulansaydı farklı eşiklerle sorgulanarak ham ortalama yine
  çıkarılırdı. Sayı tam gösterildiği için 0,1'e yuvarlama yetmez: 3-9 değerlendirmede son
  puan tüm kombinasyonlarda kesin hesaplanır; 0,5'te bu oran %2-14'e iner (Mert'in ölçümü,
  #66; aynı hesap tekrarlanıp doğrulandı).
Yuvarlama ve eşik veritabanında, alt sorguda yapılır: yanıttaki değer ile filtrenin baktığı
değer aynı ifadedir. Kalan risk (sayı ve yuvarlanmış ortalamanın zaman içindeki değişimi)
sözleşmede ve kalite raporunda belgelenir.

Değerler tek bir gruplu alt sorguyla hesaplanır ve arama sorgusuna LEFT JOIN ile eklenir;
mentör başına ayrı sorgu atılmaz.
"""

from sqlalchemy import case, func, select

from app.models.appointment import Appointment
from app.models.appointment_review import AppointmentReview
from app.models.mentor_availability_slot import MentorAvailabilitySlot

MIN_REVIEWS_FOR_AVERAGE = 3
# Yarım yıldız (0,5 adım); arayüzdeki 3 / 3,5 / 4 / 4,5 filtreleriyle uyumlu. Hesap tam sayıyla
# yapılır (×2, yuvarla, ÷2): PostgreSQL NUMERIC'te kalır ve yarımı yukarı yuvarlar (4,25 → 4,5).
# 0.5 float olarak bağlansaydı double precision'a döner, round() yarımı çifte yuvarlayabilirdi.
STEPS_PER_POINT = 2


def rating_stats():
    """mentor_user_id başına gösterilecek average_rating (0,5'e yuvarlanmış, eşik altında NULL)
    ve review_count (alt sorgu)."""
    review_count = func.count(AppointmentReview.id)
    return (
        select(
            MentorAvailabilitySlot.mentor_user_id.label("mentor_user_id"),
            case(
                (
                    review_count >= MIN_REVIEWS_FOR_AVERAGE,
                    func.round(func.avg(AppointmentReview.rating) * STEPS_PER_POINT) / STEPS_PER_POINT,
                ),
                else_=None,
            ).label("average_rating"),
            review_count.label("review_count"),
        )
        .join(Appointment, Appointment.id == AppointmentReview.appointment_id)
        .join(MentorAvailabilitySlot, MentorAvailabilitySlot.id == Appointment.slot_id)
        .group_by(MentorAvailabilitySlot.mentor_user_id)
        .subquery("rating_stats")
    )


def as_rating(value) -> float | None:
    """PostgreSQL NUMERIC'i Decimal döndürür; JSON'da sayı olarak gitsin."""
    return None if value is None else float(value)
