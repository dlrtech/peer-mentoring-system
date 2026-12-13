// Randevularım kartındaki değerlendirme bölümü (Faz 5, sorumlu: Berat).
//   puanlanmış → "Değerlendirdin: ★★★★☆ 4, Faydalı"
//   puanlanabilir → "Değerlendir" düğmesi; tıklanınca form kartın içinde açılır
//   iptal edilmiş → neden puanlanamadığını söyleyen kısa not
// Puanlanabilirlik backend'in allowed_actions listesindeki "review"dan gelir (reviewRules.canReview).

import { useEffect, useRef, useState } from 'react'
import { RATING_LABELS, canReview } from '../../services/reviewRules.js'
import ReviewForm from './ReviewForm.jsx'
import Stars from './Stars.jsx'

function GivenRating({ rating }) {
  return (
    <p className="given-rating">
      <span className="given-rating-label">Değerlendirdin:</span>
      <Stars value={rating} size={16} />
      <span className="visually-hidden">5 üzerinden</span>
      <span>
        {rating}, {RATING_LABELS[rating]}
      </span>
    </p>
  )
}

export default function ReviewSection({ appointment, onReviewed }) {
  const [open, setOpen] = useState(false)
  const triggerRef = useRef(null)
  const wasOpen = useRef(false)

  // Form "Vazgeç" ile kapanınca odak düğmeye döner.
  useEffect(() => {
    if (open) wasOpen.current = true
    else if (wasOpen.current) triggerRef.current?.focus()
  }, [open])

  if (appointment.my_rating != null) return <GivenRating rating={appointment.my_rating} />

  if (appointment.status === 'cancelled') {
    return <p className="text-muted">İptal edilen randevu değerlendirilemez.</p>
  }

  if (!canReview(appointment) || !onReviewed) return null

  if (open) {
    return (
      <ReviewForm
        appointment={appointment}
        onCancel={() => setOpen(false)}
        onReviewed={(review) => onReviewed({ ...appointment, my_rating: review.rating })}
      />
    )
  }

  return (
    <div className="appointment-actions">
      <button
        ref={triggerRef}
        type="button"
        className="btn btn-primary"
        onClick={() => setOpen(true)}
      >
        Değerlendir
      </button>
    </div>
  )
}
