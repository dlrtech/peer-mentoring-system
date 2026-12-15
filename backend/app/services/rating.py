"""Mentör puan ortalaması (Faz 5). Sorumlu: Yusuf.

Ortalama, mentörün randevularına verilmiş bütün değerlendirmelerin aritmetik ortalamasıdır
(kapanmış öğrenci hesaplarının puanları da sayılır; yorumları silinse de puanları korunur,
#58). Mentör kimliği değerlendirmede saklanmaz: değerlendirme → randevu → slot → mentör.

Değerler tek bir gruplu alt sorguyla hesaplanır ve arama sorgusuna dış birleştirmeyle
(LEFT JOIN) eklenir; mentör başına ayrı sorgu atılmaz. Filtre ham ortalamaya uygulanır
(ekrandaki yuvarlanmış değere değil); değerlendirmesi olmayan mentörün ortalaması NULL'dur,
bu yüzden `min_rating` verildiğinde sonuçta yer almaz.
"""

from sqlalchemy import func, select

from app.models.appointment import Appointment
from app.models.appointment_review import AppointmentReview
from app.models.mentor_availability_slot import MentorAvailabilitySlot


def rating_stats():
    """mentor_user_id başına average_rating ve review_count (alt sorgu)."""
    return (
        select(
            MentorAvailabilitySlot.mentor_user_id.label("mentor_user_id"),
            func.avg(AppointmentReview.rating).label("average_rating"),
            func.count(AppointmentReview.id).label("review_count"),
        )
        .join(Appointment, Appointment.id == AppointmentReview.appointment_id)
        .join(MentorAvailabilitySlot, MentorAvailabilitySlot.id == Appointment.slot_id)
        .group_by(MentorAvailabilitySlot.mentor_user_id)
        .subquery("rating_stats")
    )


def as_rating(value) -> float | None:
    """PostgreSQL ortalamayı Decimal döndürür; JSON'da sayı olarak gitsin."""
    return None if value is None else float(value)
