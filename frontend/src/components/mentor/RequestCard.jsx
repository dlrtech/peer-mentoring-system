// Gelen randevu talebi kartı (sorumlu: Miraç).
// Düğmeler sunucunun `allowed_actions` listesine göre çizilir; iş kuralları burada tekrarlanmaz (§18).
// Reddetme ve iptal geri alınamaz: önce kart içinde onay sorulur, odak "Vazgeç"e taşınır.

import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import { canViewMessages } from '../../services/messageApi.js'
import { courseLabel } from '../../services/mentorApi.js'
import { ACTION_UI, statusLabel } from '../../services/slotRules.js'
import { formatRange } from '../../services/turkeyTime.js'
import { formatDateParts } from '../../utils/dateTime.js'
import MessageThread from '../appointment/MessageThread.jsx'

const STATUS_ICONS = { pending: '⏳', approved: '✓', rejected: '✕', cancelled: '⊘', completed: '★' }

function ConfirmBox({ action, label, busy, onConfirm, onCancel }) {
  const cancelRef = useRef(null)
  useEffect(() => {
    cancelRef.current?.focus()
  }, [])
  const { question, yes } = ACTION_UI[action].confirm
  return (
    <div className="confirm-box" role="group" aria-label={`${label}: ${question}`}>
      <p style={{ margin: 0 }}>{question}</p>
      <div className="actions">
        <button
          type="button"
          className="btn btn-primary btn-small"
          disabled={busy}
          onClick={onConfirm}
        >
          {busy ? 'İşleniyor…' : yes}
        </button>
        <button
          ref={cancelRef}
          type="button"
          className="btn btn-secondary btn-small"
          disabled={busy}
          onClick={onCancel}
        >
          Vazgeç
        </button>
      </div>
    </div>
  )
}

export default function RequestCard({ appointment, busyAction, onAction }) {
  const [confirming, setConfirming] = useState(null)
  const { slot, mentee, course, status } = appointment
  const label = `${mentee.full_name}, ${formatRange(slot.starts_at, slot.ends_at)}`
  const actions = appointment.allowed_actions ?? []
  const date = formatDateParts(slot.starts_at)
  // "Yeni mesaj" bildiriminden gelindiyse bu kartın mesajları açık gelir (Berat, Faz 5).
  const openMessages = useLocation().state?.openMessagesFor === appointment.id

  function handleClick(action) {
    if (ACTION_UI[action]?.confirm) setConfirming(action)
    else onAction(appointment, action)
  }

  return (
    <li className="request-card">
      <p className="date-leaf" data-status={status} aria-hidden="true">
        <span className="date-leaf-month">{date.month}</span>
        <span className="date-leaf-day">{date.day}</span>
        <span className="date-leaf-weekday">{date.weekday}</span>
      </p>
      <div className="request-card-body">
        <div className="request-head">
          <strong>{formatRange(slot.starts_at, slot.ends_at)}</strong>
          <span className={`request-status request-${status}`}>
            <span aria-hidden="true">{STATUS_ICONS[status] ?? '•'}</span> {statusLabel(status)}
          </span>
        </div>
        <p className="request-who">
          {mentee.full_name} · {courseLabel(course)}
        </p>
        {appointment.request_note && (
          <p className="text-muted request-note">Not: {appointment.request_note}</p>
        )}

        {confirming ? (
          <ConfirmBox
            action={confirming}
            label={label}
            busy={busyAction === confirming}
            onConfirm={() => onAction(appointment, confirming)}
            onCancel={() => setConfirming(null)}
          />
        ) : (
          actions.length > 0 && (
            <div className="actions">
              {actions
                .filter((action) => ACTION_UI[action])
                .map((action) => (
                  <button
                    key={action}
                    type="button"
                    className={`btn ${ACTION_UI[action].className} btn-small`}
                    disabled={Boolean(busyAction)}
                    aria-label={`${ACTION_UI[action].label}: ${label}`}
                    onClick={() => handleClick(action)}
                  >
                    {busyAction === action ? 'İşleniyor…' : ACTION_UI[action].label}
                  </button>
                ))}
            </div>
          )
        )}
        {canViewMessages(appointment) && (
          <MessageThread appointment={appointment} defaultOpen={openMessages} />
        )}
      </div>
    </li>
  )
}
