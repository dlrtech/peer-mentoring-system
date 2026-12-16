// Randevularım listesindeki tek randevu (UC-4, sorumlu: Berat).
// Düğmeler backend'in allowed_actions listesine göre gösterilir (api-contract.md §18);
// "ne zaman iptal edilebilir" kuralı burada tekrar yazılmaz.
// İptal geri alınamadığı için önce kartın içinde onay sorulur (tarayıcı confirm() yerine:
// klavye ve ekran okuyucuyla daha tutarlı, testte de denenebilir).

import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import {
  appointmentErrorMessage,
  cancelAppointment,
  visibleActions,
} from '../../services/appointmentApi.js'
import { courseLabel } from '../../services/mentorApi.js'
import { canViewMessages } from '../../services/messageApi.js'
import { formatDateParts, formatDay, formatTimeRange } from '../../utils/dateTime.js'
import ReviewSection from '../rating/ReviewSection.jsx'
import MessageThread from './MessageThread.jsx'
import SafetyActions from './SafetyActions.jsx'
import StatusBadge from './StatusBadge.jsx'

function cancelledByText(appointment) {
  if (appointment.status !== 'cancelled' || !appointment.cancelled_by_user_id) return null
  return appointment.cancelled_by_user_id === appointment.mentee.id
    ? 'Sen iptal ettin.'
    : 'Mentör iptal etti.'
}

function CancelControls({ appointment, onCancelled }) {
  const [confirming, setConfirming] = useState(false)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const label = appointment.status === 'pending' ? 'Talebi iptal et' : 'Randevuyu iptal et'
  const keepRef = useRef(null)
  const triggerRef = useRef(null)
  const opened = useRef(false)

  // Klavye odağı kaybolmasın: onay açılınca güvenli seçenek "Vazgeç"e, kapanınca düğmeye döner.
  useEffect(() => {
    if (confirming) {
      opened.current = true
      keepRef.current?.focus()
    } else if (opened.current) {
      triggerRef.current?.focus()
    }
  }, [confirming])

  async function handleConfirm() {
    setBusy(true)
    setError('')
    try {
      onCancelled(await cancelAppointment(appointment.id))
    } catch (err) {
      setBusy(false)
      setConfirming(false)
      setError(appointmentErrorMessage(err))
    }
  }

  return (
    <div className="appointment-actions">
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      {confirming ? (
        <div role="group" aria-label="İptal onayı" className="cancel-confirm">
          <p>Bu randevuyu iptal etmek istediğine emin misin? Bu işlem geri alınamaz.</p>
          <button type="button" className="btn btn-danger" onClick={handleConfirm} disabled={busy}>
            {busy ? 'İptal ediliyor…' : 'Evet, iptal et'}
          </button>
          <button
            ref={keepRef}
            type="button"
            className="btn btn-secondary"
            onClick={() => setConfirming(false)}
            disabled={busy}
          >
            Vazgeç
          </button>
        </div>
      ) : (
        <button
          ref={triggerRef}
          type="button"
          className="btn btn-secondary"
          onClick={() => setConfirming(true)}
        >
          {label}
        </button>
      )}
    </div>
  )
}

// safety: "⋯" menüsünün durumu ve geri çağrıları (SafetyActions); verilmezse menü gösterilmez.
// onReviewed: değerlendirme gönderilince güncel randevuyla çağrılır (Faz 5 puanlama).
export default function AppointmentCard({
  appointment,
  highlighted = false,
  onCancelled,
  onReviewed,
  safety = null,
}) {
  const { slot, course, mentor, request_note: note } = appointment
  const canCancel = visibleActions(appointment).includes('cancel')
  const cancelledBy = cancelledByText(appointment)
  const date = formatDateParts(slot.starts_at)
  const openMessages = useLocation().state?.openMessagesFor === appointment.id

  return (
    <article className="card appointment-card" data-highlighted={highlighted || undefined}>
      <p className="date-leaf" data-status={appointment.status} aria-hidden="true">
        <span className="date-leaf-month">{date.month}</span>
        <span className="date-leaf-day">{date.day}</span>
        <span className="date-leaf-weekday">{date.weekday}</span>
      </p>
      <div className="appointment-card-body">
        <div className="appointment-card-header">
          <h3 className="appointment-card-title">
            {formatDay(slot.starts_at)} · {formatTimeRange(slot.starts_at, slot.ends_at)}
          </h3>
          <StatusBadge status={appointment.status} />
        </div>
        <p>
          {courseLabel(course)} · {mentor.full_name}
        </p>
        {note && <p className="text-muted appointment-note">Notun: {note}</p>}
        {cancelledBy && <p className="text-muted">{cancelledBy}</p>}
        {canViewMessages(appointment) && (
          <MessageThread appointment={appointment} defaultOpen={openMessages} />
        )}
        {canCancel && <CancelControls appointment={appointment} onCancelled={onCancelled} />}
        <ReviewSection appointment={appointment} onReviewed={onReviewed} />
        {safety && <SafetyActions appointment={appointment} {...safety} />}
      </div>
    </article>
  )
}
