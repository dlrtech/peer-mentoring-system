// Tamamlanan randevu için değerlendirme formu (Faz 5, sorumlu: Berat). Randevularım kartının
// içinde açılır. Puan zorunlu (1–5), yorum isteğe bağlı (en fazla 1000 karakter).
// Yıldızlar gerçek radyo düğmeleridir: Tab ile gruba girilir, ok tuşlarıyla puan değişir.
// Gönderilen değerlendirme değiştirilemez ve silinemez; form bunu göndermeden önce söyler.

import { useEffect, useId, useRef, useState } from 'react'
import {
  appointmentErrorMessage,
  createReview,
  getAppointment,
} from '../../services/appointmentApi.js'
import { COMMENT_MAX_LENGTH, RATING_LABELS } from '../../services/reviewRules.js'
import { Star } from './Stars.jsx'

function RatingInput({ value, onChange, error, inputRef }) {
  const [hovered, setHovered] = useState(null)
  const name = useId()
  const shown = hovered ?? value

  return (
    <fieldset className="rating-input" aria-describedby={error ? `${name}-error` : undefined}>
      <legend>Bu ders sana ne kadar faydalı oldu?</legend>
      <div className="rating-input-row">
        <div className="rating-input-stars" onMouseLeave={() => setHovered(null)}>
          {[1, 2, 3, 4, 5].map((n) => (
            <label key={n} className="rating-star" onMouseEnter={() => setHovered(n)}>
              <input
                ref={n === 1 ? inputRef : undefined}
                type="radio"
                name={name}
                value={n}
                checked={value === n}
                onChange={() => onChange(n)}
                className="visually-hidden"
              />
              <Star filled={shown !== null && n <= shown} size={32} />
              <span className="visually-hidden">
                {n} yıldız: {RATING_LABELS[n]}
              </span>
            </label>
          ))}
        </div>
        <p className="rating-input-meaning" aria-hidden="true">
          {shown ? `${shown}, ${RATING_LABELS[shown]}` : ''}
        </p>
      </div>
      {error && (
        <p id={`${name}-error`} className="field-error">
          {error}
        </p>
      )}
    </fieldset>
  )
}

// onAlreadyReviewed: 409 sonrası randevu yeniden alınınca (my_rating dolu) kartı güncellemek için.
export default function ReviewForm({ appointment, onReviewed, onCancel, onAlreadyReviewed }) {
  const [rating, setRating] = useState(null)
  const [comment, setComment] = useState('')
  const [ratingError, setRatingError] = useState('')
  const [submitError, setSubmitError] = useState('')
  const [busy, setBusy] = useState(false)
  const firstStarRef = useRef(null)
  const commentId = useId()

  // Form açılınca odak ilk yıldıza gelir; klavyeyle ok tuşları hemen kullanılabilir.
  useEffect(() => firstStarRef.current?.focus(), [])

  function pick(value) {
    setRating(value)
    setRatingError('')
  }

  async function handleSubmit(event) {
    event.preventDefault()
    if (!rating) {
      setRatingError('Göndermek için bir puan seç.')
      firstStarRef.current?.focus()
      return
    }
    setBusy(true)
    setSubmitError('')
    try {
      onReviewed(await createReview(appointment.id, { rating, comment }))
    } catch (error) {
      if (await refreshIfAlreadyReviewed(error)) return
      setBusy(false)
      setSubmitError(appointmentErrorMessage(error))
    }
  }

  // 409: başka sekmeden/cihazdan değerlendirilmiş ya da ilk yanıt kaybolmuş olabilir. Randevu
  // yeniden alınır; puan doluysa kart "Değerlendirdin" hâline geçer. Başka bir 409 nedeniyse
  // (ör. henüz değerlendirmeye açık değil) form ve hata mesajı kalır.
  async function refreshIfAlreadyReviewed(error) {
    if (error?.status !== 409 || !onAlreadyReviewed) return false
    try {
      const fresh = await getAppointment(appointment.id)
      if (fresh?.my_rating == null) return false
      onAlreadyReviewed(fresh)
      return true
    } catch {
      return false
    }
  }

  return (
    <form className="review-form" onSubmit={handleSubmit} noValidate>
      <RatingInput value={rating} onChange={pick} error={ratingError} inputRef={firstStarRef} />

      <div className="field">
        <label htmlFor={commentId}>Yorumun (isteğe bağlı)</label>
        <textarea
          id={commentId}
          rows={3}
          maxLength={COMMENT_MAX_LENGTH}
          value={comment}
          onChange={(event) => setComment(event.target.value)}
          aria-describedby={`${commentId}-hint`}
        />
        <p id={`${commentId}-hint`} className="text-muted review-form-hint">
          {/* Ada ek getirilmez ("Can'ın" / "Elif'in" ünlü uyumu): cümle adsız kurulur. */}
          <span>
            Yorumun mentörün sayfasında yalnızca ay bilgisiyle görünür; verdiğin tekil puan ve adın
            görünmez.
          </span>
          <span className="note-count">
            {comment.length} / {COMMENT_MAX_LENGTH}
          </span>
        </p>
      </div>

      <p className="review-form-warning">
        Gönderdikten sonra puanını ve yorumunu değiştiremez ya da silemezsin.
      </p>

      {submitError && (
        <p className="field-error" role="alert">
          {submitError}
        </p>
      )}

      <div className="review-form-actions">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Gönderiliyor…' : 'Değerlendirmeyi gönder'}
        </button>
        <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>
          Vazgeç
        </button>
      </div>
    </form>
  )
}
