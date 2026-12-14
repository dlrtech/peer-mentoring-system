// Mentörün uygunluk saatleri (sorumlu: Miraç). Sözleşme: docs/api-contract.md §20.
// - Yeni aralık: gün + başlangıç + bitiş (Türkiye saati). Çakışma ve geçmiş saat sunucuda da denetlenir.
// - Kaldırma = pasifleştirme. Bekleyen/onaylı randevusu olan aralık kaldırılamaz (409, sunucu mesajı).

import { useState } from 'react'
import { createSlot, deactivateSlot, detailMessage } from '../../services/mentorAppointmentApi.js'
import { toSlotBody, upcomingSlots, validateSlotForm } from '../../services/slotRules.js'
import {
  formatDay,
  formatRange,
  formatTime,
  todayKey,
  tomorrowKey,
} from '../../services/turkeyTime.js'

const FIELDS = ['date', 'start', 'end']
const LABELS = { date: 'Gün', start: 'Başlangıç', end: 'Bitiş' }

function AddSlotForm({ onAdded }) {
  const [values, setValues] = useState(() => ({
    date: tomorrowKey(),
    start: '18:00',
    end: '19:00',
  }))
  const [errors, setErrors] = useState({})
  const [submitError, setSubmitError] = useState('')
  const [saving, setSaving] = useState(false)

  const update = (field) => (event) =>
    setValues((current) => ({ ...current, [field]: event.target.value }))

  async function handleSubmit(event) {
    event.preventDefault()
    setSubmitError('')
    const found = validateSlotForm(values)
    setErrors(found)
    const first = FIELDS.find((field) => found[field])
    if (first) {
      document.getElementById(`slot-${first}`)?.focus()
      return
    }
    setSaving(true)
    try {
      onAdded(await createSlot(toSlotBody(values)))
    } catch (error) {
      setSubmitError(detailMessage(error))
    } finally {
      setSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} noValidate aria-labelledby="add-slot-heading">
      <h3 id="add-slot-heading">Yeni uygun saat ekle</h3>
      {submitError && (
        <div className="alert alert-error" role="alert">
          {submitError}
        </div>
      )}
      <div className="slot-form-row">
        {FIELDS.map((field) => (
          <div className="field" key={field}>
            <label htmlFor={`slot-${field}`}>{LABELS[field]}</label>
            <input
              id={`slot-${field}`}
              type={field === 'date' ? 'date' : 'time'}
              min={field === 'date' ? todayKey() : undefined}
              value={values[field]}
              onChange={update(field)}
              aria-invalid={Boolean(errors[field])}
              aria-describedby={errors[field] ? `slot-${field}-error` : undefined}
            />
            {errors[field] && (
              <span id={`slot-${field}-error`} className="field-error">
                {errors[field]}
              </span>
            )}
          </div>
        ))}
      </div>
      <p className="text-muted slot-form-hint">
        Saatler Türkiye saatidir. Öğrenciler bu aralıklardan randevu talep eder.
      </p>
      <button type="submit" className="btn btn-primary" disabled={saving}>
        {saving ? 'Ekleniyor…' : 'Saati ekle'}
      </button>
    </form>
  )
}

function SlotItem({ slot, removing, onRemove }) {
  const [confirming, setConfirming] = useState(false)
  const label = formatRange(slot.starts_at, slot.ends_at)
  return (
    <li className="slot-item">
      <span className="slot-when">
        <span className="slot-day">{formatDay(slot.starts_at)}</span>
        <span className="visually-hidden"> · </span>
        <span className="slot-time">
          {formatTime(slot.starts_at)} – {formatTime(slot.ends_at)}
        </span>
      </span>
      {confirming ? (
        <span className="actions" role="group" aria-label={`${label} saatini kaldırmayı onayla`}>
          <button
            type="button"
            className="btn btn-primary btn-small"
            disabled={removing}
            onClick={() => onRemove(slot)}
          >
            {removing ? 'Kaldırılıyor…' : 'Evet, kaldır'}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            disabled={removing}
            onClick={() => setConfirming(false)}
          >
            Vazgeç
          </button>
        </span>
      ) : (
        <button
          type="button"
          className="btn btn-secondary btn-small"
          aria-label={`${label} saatini kaldır`}
          onClick={() => setConfirming(true)}
        >
          Kaldır
        </button>
      )}
    </li>
  )
}

export default function SlotManager({ slots, onChange }) {
  const [removingId, setRemovingId] = useState(null)
  const [notice, setNotice] = useState(null)
  const visible = upcomingSlots(slots)

  function handleAdded(slot) {
    onChange((current) =>
      [...current, slot].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at)),
    )
    setNotice({ type: 'success', text: `${formatRange(slot.starts_at, slot.ends_at)} eklendi.` })
  }

  async function handleRemove(slot) {
    setRemovingId(slot.id)
    setNotice(null)
    try {
      await deactivateSlot(slot.id)
      onChange((current) => current.filter((item) => item.id !== slot.id))
      setNotice({
        type: 'success',
        text: `${formatRange(slot.starts_at, slot.ends_at)} kaldırıldı.`,
      })
    } catch (error) {
      setNotice({ type: 'error', text: detailMessage(error) })
    } finally {
      setRemovingId(null)
    }
  }

  return (
    <section className="card slot-manager" aria-labelledby="slots-heading">
      <h2 id="slots-heading">Uygun saatlerim</h2>
      {notice && (
        <div
          className={`alert alert-${notice.type}`}
          role={notice.type === 'error' ? 'alert' : 'status'}
        >
          {notice.text}
        </div>
      )}
      {visible.length === 0 ? (
        <p className="text-muted">
          Henüz uygun saat eklemedin. Öğrencilerin randevu talep edebilmesi için aşağıdan saat ekle.
        </p>
      ) : (
        <ul className="slot-list" aria-label="Uygun saatlerim">
          {visible.map((slot) => (
            <SlotItem
              key={slot.id}
              slot={slot}
              removing={removingId === slot.id}
              onRemove={handleRemove}
            />
          ))}
        </ul>
      )}
      <AddSlotForm onAdded={handleAdded} />
    </section>
  )
}
