// Randevu talebi sayfasında mentörün puan özeti ve öğrenci yorumları (Faz 5, sorumlu: Berat).
// Gizlilik (#66, #67; api-contract.md §25): listede tekil puan ve öğrenci kimliği yoktur, tarih
// yalnızca ay olarak ("YYYY-MM") gelir; yalnızca yorum metni olan kayıtlar listelenir ve
// mentörün 3'ten az değerlendirmesi varsa liste boş döner.

import { useEffect, useState } from 'react'
import { appointmentErrorMessage } from '../../services/appointmentApi.js'
import { REVIEWS_PAGE_SIZE, listMentorReviews } from '../../services/reviewApi.js'
import { formatRating, hasRating, noRatingText } from '../../services/reviewRules.js'
import { formatReviewMonth } from '../../utils/reviewMonth.js'
import { Star } from './Stars.jsx'

const REVIEWS_HEADING_ID = 'ogrenci-yorumlari'

// Düz hash bağlantısı (#ogrenci-yorumlari) tarayıcıda yeni bir geçmiş kaydı açar; React Router
// bu kayıtta rota durumunu (arama kartından taşınan mentör bilgisi) bulamaz ve sayfa "Mentör
// bilgisi bulunamadı" ekranına düşer (Hilal'in final manuel testi, M1). Bu yüzden adres
// değiştirilmez: yorumlar başlığına kaydırılır ve klavye odağı başlığa taşınır.
function goToReviews(event) {
  event.preventDefault()
  const heading = document.getElementById(REVIEWS_HEADING_ID)
  heading?.scrollIntoView?.({ block: 'start' })
  heading?.focus()
}

// Talep sayfasının yan kartında: büyük ortalama ve yorumlara giden bağlantı.
export function RatingSummary({ mentor }) {
  if (!hasRating(mentor)) {
    return <p className="rating-summary rating-summary-empty">{noRatingText(mentor)}</p>
  }
  return (
    <div className="rating-summary">
      <p className="rating-summary-value">
        <span className="visually-hidden">Ortalama puan:</span>
        {formatRating(mentor.average_rating)}
      </p>
      <div>
        <p className="rating-summary-scale">
          <Star filled size={18} /> 5 üzerinden
        </p>
        <a href={`#${REVIEWS_HEADING_ID}`} onClick={goToReviews}>
          {mentor.review_count} değerlendirme
        </a>
      </div>
    </div>
  )
}

function useReviewPages(mentorId) {
  const [state, setState] = useState({ status: 'loading', items: [], hasMore: false, error: '' })
  const [offset, setOffset] = useState(0)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    listMentorReviews(mentorId, { limit: REVIEWS_PAGE_SIZE, offset }, { signal: controller.signal })
      .then((data) =>
        setState((current) => ({
          status: 'ready',
          items: offset === 0 ? data.items : [...current.items, ...data.items],
          hasMore: data.has_more,
          error: '',
        })),
      )
      .catch((error) => {
        if (error?.name === 'AbortError') return
        setState((current) => ({
          ...current,
          status: 'error',
          error: appointmentErrorMessage(error),
        }))
      })
    return () => controller.abort()
  }, [mentorId, offset, attempt])

  return {
    ...state,
    loadMore: () => {
      setState((current) => ({ ...current, status: 'loading' }))
      // Önceki sayfa hata verdiyse offset zaten o sayfayı gösteriyor: aynısını tekrar iste, atlama.
      if (state.status === 'error') setAttempt((count) => count + 1)
      else setOffset((current) => current + REVIEWS_PAGE_SIZE)
    },
    retry: () => {
      setState((current) => ({ ...current, status: 'loading' }))
      setAttempt((count) => count + 1)
    },
  }
}

function ReviewItem({ review }) {
  return (
    <li className="review-item">
      <p className="review-item-text">{review.comment}</p>
      <p className="text-muted review-item-date">{formatReviewMonth(review.created_at)}</p>
    </li>
  )
}

function ReviewList({ reviews }) {
  if (reviews.status === 'error' && reviews.items.length === 0) {
    return (
      <div className="alert alert-error" role="alert">
        <p>Yorumlar yüklenemedi. {reviews.error}</p>
        <button type="button" className="btn btn-secondary" onClick={reviews.retry}>
          Tekrar dene
        </button>
      </div>
    )
  }
  if (reviews.status === 'loading' && reviews.items.length === 0) {
    return <p role="status">Yorumlar yükleniyor…</p>
  }
  return (
    <>
      <ul className="review-list">
        {reviews.items.map((review, index) => (
          <ReviewItem key={`${review.created_at}-${index}`} review={review} />
        ))}
      </ul>
      {reviews.status === 'ready' && reviews.items.length === 0 && (
        <p className="text-muted">Henüz yazılı yorum yok.</p>
      )}
      {reviews.status === 'error' && (
        <p className="field-error" role="alert">
          {reviews.error}
        </p>
      )}
      {reviews.hasMore && (
        <button
          type="button"
          className="btn btn-secondary review-more"
          onClick={reviews.loadMore}
          disabled={reviews.status === 'loading'}
        >
          {reviews.status === 'loading' ? 'Yükleniyor…' : 'Daha fazla yorum göster'}
        </button>
      )}
    </>
  )
}

function ReviewsSection({ mentor }) {
  const reviews = useReviewPages(mentor.mentor_id)
  return (
    <section className="mentor-reviews" aria-labelledby={REVIEWS_HEADING_ID}>
      <div className="mentor-reviews-head">
        <h2 id={REVIEWS_HEADING_ID} tabIndex={-1}>
          Öğrenci yorumları
        </h2>
        <p className="text-muted">
          {mentor.review_count} değerlendirme · yalnızca yazılı yorumlar listelenir
        </p>
      </div>
      <ReviewList reviews={reviews} />
    </section>
  )
}

// Değerlendirmesi olmayan mentörde bölüm hiç çizilmez (yan kart "Henüz değerlendirme yok" der).
export default function MentorReviews({ mentor }) {
  if (!hasRating(mentor)) return null
  // key: mentör değişince yorum listesi ve sayfalama durumu sıfırlanır.
  return <ReviewsSection key={mentor.mentor_id} mentor={mentor} />
}
