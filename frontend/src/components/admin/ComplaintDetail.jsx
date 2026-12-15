// Şikâyet ayrıntısı: randevunun mesajları (delil) ve gerekçeli karar formu (Faz 5, UC-7, Miraç).
// Sözleşme: docs/api-contract.md §24. Admin yalnızca şikâyet açılmış randevunun mesajlarını
// okur (QR-09). Mesaj gövdesi düz metindir (QR-11); React metni kaçışlayarak basar, HTML yorumlanmaz.

import { useEffect, useId, useRef, useState } from 'react'
import {
  adminErrorMessage,
  decideComplaint,
  DECISION_OPTIONS,
  DECISION_REASON_MAX,
  DECISION_REASON_MIN,
  listComplaintMessages,
  MESSAGE_PAGE_SIZE,
  validateDecision,
} from '../../services/adminApi.js'
import { formatWhen } from './formatWhen.js'

// Mesajı yazan kişinin şikâyetteki yeri; delili okurken kimin ne dediği karışmasın.
function sideOf(complaint, senderId) {
  if (senderId === complaint.reporter.id) return { key: 'reporter', label: 'Şikâyet eden' }
  if (senderId === complaint.reported_user.id) return { key: 'reported', label: 'Şikâyet edilen' }
  return null
}

const appendNew = (current, incoming) => {
  const seen = new Set(current.map((item) => item.id))
  return [...current, ...incoming.filter((item) => !seen.has(item.id))]
}

function useComplaintMessages(complaintId) {
  const [state, setState] = useState({ status: 'loading', items: [], hasMore: false, error: '' })
  const [attempt, setAttempt] = useState(0)
  const [more, setMore] = useState({ loading: false, error: '' })

  useEffect(() => {
    const controller = new AbortController()
    listComplaintMessages(
      complaintId,
      { limit: MESSAGE_PAGE_SIZE, offset: 0 },
      { signal: controller.signal },
    )
      .then((page) => {
        if (controller.signal.aborted) return
        setState({ status: 'ready', items: page.items, hasMore: page.has_more, error: '' })
      })
      .catch((error) => {
        if (controller.signal.aborted) return
        setState({ status: 'error', items: [], hasMore: false, error: adminErrorMessage(error) })
      })
    return () => controller.abort()
  }, [complaintId, attempt])

  function retry() {
    setState({ status: 'loading', items: [], hasMore: false, error: '' })
    setAttempt((value) => value + 1)
  }

  async function loadMore() {
    setMore({ loading: true, error: '' })
    try {
      const page = await listComplaintMessages(complaintId, {
        limit: MESSAGE_PAGE_SIZE,
        offset: state.items.length,
      })
      setState((current) => ({
        ...current,
        items: appendNew(current.items, page.items),
        hasMore: page.has_more,
      }))
      setMore({ loading: false, error: '' })
    } catch (error) {
      setMore({ loading: false, error: adminErrorMessage(error) })
    }
  }

  return { state, more, retry, loadMore }
}

function EvidenceMessage({ complaint, message }) {
  const side = sideOf(complaint, message.sender.id)
  return (
    <li className="admin-message" data-side={side?.key}>
      <p className="message-meta">
        <span className="message-sender">{message.sender.full_name}</span>
        {side && <span className="badge badge-neutral">{side.label}</span>}
        <time dateTime={message.created_at}>{formatWhen(message.created_at)}</time>
      </p>
      <p className="message-body">{message.body}</p>
    </li>
  )
}

function MessageListBody({ complaint, state, onRetry }) {
  if (state.status === 'loading') return <p className="text-muted">Mesajlar yükleniyor…</p>
  if (state.status === 'error') {
    return (
      <div className="alert alert-error" role="alert">
        <p style={{ margin: 0 }}>Mesajlar yüklenemedi: {state.error}</p>
        <button type="button" className="btn btn-secondary btn-small" onClick={onRetry}>
          Tekrar dene
        </button>
      </div>
    )
  }
  if (state.items.length === 0) {
    return <p className="text-muted">Bu randevuda hiç mesaj yazılmamış.</p>
  }
  return (
    <ol className="admin-message-list" aria-label="Randevu mesajları">
      {state.items.map((message) => (
        <EvidenceMessage key={message.id} complaint={complaint} message={message} />
      ))}
    </ol>
  )
}

export function ComplaintMessages({ complaint }) {
  const { state, more, retry, loadMore } = useComplaintMessages(complaint.id)
  const headingId = useId()

  return (
    <section className="admin-evidence" aria-labelledby={headingId}>
      <h4 id={headingId}>Randevu mesajları</h4>
      <MessageListBody complaint={complaint} state={state} onRetry={retry} />
      {more.error && (
        <p className="field-error" role="alert">
          Daha fazla mesaj yüklenemedi: {more.error}
        </p>
      )}
      {state.status === 'ready' && state.hasMore && (
        <button
          type="button"
          className="btn btn-secondary btn-small"
          disabled={more.loading}
          onClick={loadMore}
        >
          {more.loading ? 'Yükleniyor…' : 'Daha fazla mesaj yükle'}
        </button>
      )}
    </section>
  )
}

// Karar kesindir: kaydedildikten sonra değiştirilemez (Faz 2 kararı, §24).
// 404 / 409: şikâyet silinmiş ya da başka bir admin karar vermiş; kuyruk bunu listeden düşürür.
export function DecisionForm({ complaint, onDecided, onGone }) {
  const [values, setValues] = useState({ status: '', reason: '' })
  const [errors, setErrors] = useState({})
  const [formError, setFormError] = useState('')
  const [busy, setBusy] = useState(false)
  const firstOptionRef = useRef(null)
  const reasonRef = useRef(null)
  const id = useId()

  const describedBy = (field, extra = '') =>
    [extra, errors[field] && `${id}-${field}-error`].filter(Boolean).join(' ') || undefined

  function handleFailure(error) {
    if (error.status === 404 || error.status === 409) {
      onGone(complaint, adminErrorMessage(error))
      return
    }
    setFormError(adminErrorMessage(error))
  }

  async function handleSubmit(event) {
    event.preventDefault()
    const found = validateDecision(values)
    setErrors(found)
    setFormError('')
    if (found.status) return firstOptionRef.current?.focus()
    if (found.reason) return reasonRef.current?.focus()
    setBusy(true)
    try {
      onDecided(await decideComplaint(complaint.id, values))
    } catch (error) {
      handleFailure(error)
    } finally {
      setBusy(false)
    }
  }

  // Alan değişince o alanın hatası kalkar; doğrulama yeniden "Kararı kaydet"te yapılır.
  const update = (field) => (event) => {
    setValues({ ...values, [field]: event.target.value })
    setErrors((current) => {
      const next = { ...current }
      delete next[field]
      return next
    })
  }

  return (
    <form
      className="decision-form"
      aria-labelledby={`${id}-title`}
      noValidate
      onSubmit={handleSubmit}
    >
      <h4 id={`${id}-title`}>Karar ver</h4>
      <p className="field-hint">
        Karar kesindir, sonradan değiştirilemez. Kararı veren kişi, gerekçe ve zaman denetim
        kaydında saklanır. Şikâyet otomatik ceza doğurmaz.
      </p>
      <fieldset className="decision-options" aria-describedby={describedBy('status')}>
        <legend>Karar</legend>
        {DECISION_OPTIONS.map((option, index) => (
          <label key={option.value} className="decision-option">
            <input
              ref={index === 0 ? firstOptionRef : undefined}
              type="radio"
              name={`${id}-status`}
              value={option.value}
              checked={values.status === option.value}
              onChange={update('status')}
            />
            <span>
              <strong>{option.label}</strong> <span className="text-muted">{option.hint}</span>
            </span>
          </label>
        ))}
      </fieldset>
      {errors.status && (
        <p id={`${id}-status-error`} className="field-error">
          {errors.status}
        </p>
      )}
      <div className="field">
        <label htmlFor={`${id}-reason`}>Gerekçe</label>
        <textarea
          ref={reasonRef}
          id={`${id}-reason`}
          rows={4}
          maxLength={DECISION_REASON_MAX}
          value={values.reason}
          onChange={update('reason')}
          aria-invalid={Boolean(errors.reason)}
          aria-describedby={describedBy('reason', `${id}-count`)}
        />
        <p id={`${id}-count`} className="field-hint">
          {values.reason.trim().length} / {DECISION_REASON_MAX} · en az {DECISION_REASON_MIN}{' '}
          karakter
        </p>
        {errors.reason && (
          <p id={`${id}-reason-error`} className="field-error">
            {errors.reason}
          </p>
        )}
      </div>
      {formError && (
        <div className="alert alert-error" role="alert">
          {formError}
        </div>
      )}
      <button type="submit" className="btn btn-primary" disabled={busy}>
        {busy ? 'Kaydediliyor…' : 'Kararı kaydet'}
      </button>
    </form>
  )
}
