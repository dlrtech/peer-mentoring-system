// Randevularım kartındaki değerlendirme bölümü (Faz 5, sorumlu: Berat).
//   puanlanmış → "Değerlendirdin: ★★★★☆ 4, Faydalı"
//   puanlanabilir → "Değerlendir" düğmesi; tıklanınca form kartın içinde açılır
//   iptal edilmiş → neden puanlanamadığını söyleyen kısa not
// Puanlanabilirlik backend'in allowed_actions listesindeki "review"dan gelir (reviewRules.canReview).

import { useEffect, useRef, useState } from 'react'
import { RATING_LABELS, canReview } from '../../services/reviewRules.js'
import ReviewForm from './ReviewForm.jsx'
import Stars from './Stars.jsx'

// tabIndex -1: gönderimden sonra form kaybolunca odak buraya taşınır (body'ye düşmez).
function GivenRating({ rating, focusRef }) {
  return (
    <p className="given-rating" ref={focusRef} tabIndex={-1}>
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
  const givenRef = useRef(null)
  const wasOpen = useRef(false)
  const rated = appointment.my_rating != null

  // Form "Vazgeç" ile kapanınca odak düğmeye, gönderilince verilen puana gider.
  useEffect(() => {
    if (open) {
      wasOpen.current = true
      return
    }
    if (!wasOpen.current) return
    wasOpen.current = false
    ;(rated ? givenRef : triggerRef).current?.focus()
  }, [open, rated])

  if (rated) return <GivenRating rating={appointment.my_rating} focusRef={givenRef} />

  if (appointment.status === 'cancelled') {
    return <p className="text-muted">İptal edilen randevu değerlendirilemez.</p>
  }

  if (!canReview(appointment) || !onReviewed) return null

  if (open) {
    return (
      <ReviewForm
        appointment={appointment}
        onCancel={() => setOpen(false)}
        onAlreadyReviewed={(fresh) => {
          setOpen(false)
          // İkinci argüman: puan bu istekle kaydedilmedi, zaten vardı (duyuru metni buna bağlı).
          onReviewed(fresh, { alreadyReviewed: true })
        }}
        onReviewed={(review) => {
          setOpen(false)
          onReviewed({ ...appointment, my_rating: review.rating })
        }}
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
