// Randevu kartındaki "⋯" menüsü: Şikâyet et / Engelle (UC-4, sorumlu: Berat).
// Tasarım: Faz 2 notları §3 — randevu hangi durumda olursa olsun görünür, seansın bitmesi beklenmez.
// Kurallar sunucuda (api-contract.md §21-22); burada akış, form doğrulaması ve odak yönetimi var.
// Menü ve paneller kartın içinde açılır (iptal onayıyla aynı yöntem). Esc kapatır; kapanınca
// odak "⋯" düğmesine döner.

import { useEffect, useId, useRef, useState } from 'react'
import { appointmentErrorMessage } from '../../services/appointmentApi.js'
import {
  blockByAppointment,
  COMPLAINT_CATEGORIES,
  COMPLAINT_DESCRIPTION_MAX,
  COMPLAINT_DESCRIPTION_MIN,
  complaintCode,
  counterpart,
  createComplaint,
  unblock,
  validateComplaint,
} from '../../services/safetyApi.js'

// Panel açılınca içindeki ilk düğme veya alan odaklanır.
function useFocusFirst() {
  const ref = useRef(null)
  useEffect(() => {
    ref.current?.querySelector('button, select, textarea')?.focus()
  }, [])
  return ref
}

function SafetyMenu({ blocked, complained, onChoose }) {
  const ref = useFocusFirst()
  return (
    <div ref={ref} role="group" aria-label="Diğer işlemler" className="safety-menu">
      {!complained && (
        <button type="button" className="btn btn-secondary" onClick={() => onChoose('complaint')}>
          Şikâyet et
        </button>
      )}
      {blocked ? (
        <button type="button" className="btn btn-secondary" onClick={() => onChoose('unblock')}>
          Engeli kaldır
        </button>
      ) : (
        <button type="button" className="btn btn-secondary" onClick={() => onChoose('block')}>
          Engelle
        </button>
      )}
    </div>
  )
}

// hidesFromSearch: karşı taraf mentörse engel sonrası aramada ve boş saatlerde görünmez (#47).
// Ters yön (mentör seni engellediyse) bilerek görünür kalır; o durumda talep 403 alır.
function BlockConfirm({ name, hidesFromSearch, busy, onConfirm, onCancel }) {
  const keepRef = useRef(null)
  // Güvenli seçenek önce: odak "Vazgeç"e gelir (iptal onayıyla aynı).
  useEffect(() => keepRef.current?.focus(), [])
  return (
    <div role="group" aria-label="Engelleme onayı" className="cancel-confirm safety-panel">
      <p>
        Engellersen {name} ile aranızda yeni randevu veya mesaj oluşturulamaz
        {hidesFromSearch && ' ve mentör aramada görünmez'}. Mevcut randevular iptal olmaz; engeli
        istediğin zaman buradan kaldırabilirsin.
      </p>
      <button type="button" className="btn btn-danger" onClick={onConfirm} disabled={busy}>
        {busy ? 'Engelleniyor…' : 'Evet, engelle'}
      </button>
      <button
        ref={keepRef}
        type="button"
        className="btn btn-secondary"
        onClick={onCancel}
        disabled={busy}
      >
        Vazgeç
      </button>
    </div>
  )
}

function ComplaintForm({ name, busy, onSubmit, onCancel }) {
  const ref = useFocusFirst()
  const id = useId()
  const [category, setCategory] = useState('')
  const [description, setDescription] = useState('')
  const [errors, setErrors] = useState({})

  function handleSubmit(event) {
    event.preventDefault()
    const found = validateComplaint({ category, description })
    setErrors(found)
    const firstInvalid = ['category', 'description'].find((field) => found[field])
    if (firstInvalid) document.getElementById(`${id}-${firstInvalid}`)?.focus()
    else onSubmit({ category, description })
  }

  const describedBy = (field, extra = '') =>
    [extra, errors[field] && `${id}-${field}-error`].filter(Boolean).join(' ') || undefined

  return (
    <form
      ref={ref}
      className="safety-panel"
      aria-label={`${name} hakkında şikâyet`}
      noValidate
      onSubmit={handleSubmit}
    >
      <p className="field-hint">Şikâyetin karşı tarafa gösterilmez. Yetkili bir admin inceler.</p>
      <div className="field">
        <label htmlFor={`${id}-category`}>Neden</label>
        <select
          id={`${id}-category`}
          value={category}
          onChange={(event) => setCategory(event.target.value)}
          aria-invalid={Boolean(errors.category)}
          aria-describedby={describedBy('category')}
        >
          <option value="">Neden seç</option>
          {COMPLAINT_CATEGORIES.map((item) => (
            <option key={item.value} value={item.value}>
              {item.label}
            </option>
          ))}
        </select>
        {errors.category && (
          <p id={`${id}-category-error`} className="field-error">
            {errors.category}
          </p>
        )}
      </div>
      <div className="field">
        <label htmlFor={`${id}-description`}>Açıklama</label>
        <textarea
          id={`${id}-description`}
          rows={4}
          maxLength={COMPLAINT_DESCRIPTION_MAX}
          value={description}
          onChange={(event) => setDescription(event.target.value)}
          aria-invalid={Boolean(errors.description)}
          aria-describedby={describedBy('description', `${id}-count`)}
        />
        <p id={`${id}-count`} className="field-hint">
          {description.trim().length} / {COMPLAINT_DESCRIPTION_MAX} · en az{' '}
          {COMPLAINT_DESCRIPTION_MIN} karakter
        </p>
        {errors.description && (
          <p id={`${id}-description-error`} className="field-error">
            {errors.description}
          </p>
        )}
      </div>
      <div className="appointment-actions">
        <button type="submit" className="btn btn-primary" disabled={busy}>
          {busy ? 'Gönderiliyor…' : 'Şikâyeti gönder'}
        </button>
        <button type="button" className="btn btn-secondary" onClick={onCancel} disabled={busy}>
          Vazgeç
        </button>
      </div>
    </form>
  )
}

function SafetyStatus({ name, blocked, complaint }) {
  return (
    <>
      {blocked && <p className="text-muted">{name} engellendi.</p>}
      {complaint && (
        <p className="text-muted">
          Şikâyetin alındı · {complaintCode(complaint)}. Yetkili bir admin inceleyecek.
        </p>
      )}
    </>
  )
}

export default function SafetyActions({
  appointment,
  blocked = false,
  complaint = null,
  onBlocked,
  onUnblocked,
  onComplained,
}) {
  const other = counterpart(appointment)
  const [mode, setMode] = useState('closed') // closed | menu | complaint | block
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const toggleRef = useRef(null)
  const wasOpen = useRef(false)
  const panelId = useId()

  useEffect(() => {
    if (mode !== 'closed') wasOpen.current = true
    else if (wasOpen.current) toggleRef.current?.focus()
  }, [mode])

  async function run(request, onDone) {
    setBusy(true)
    setError('')
    try {
      onDone(await request())
      setMode('closed')
    } catch (err) {
      setError(appointmentErrorMessage(err))
    } finally {
      setBusy(false)
    }
  }

  function choose(next) {
    if (next === 'unblock')
      run(
        () => unblock(other.id),
        () => onUnblocked(other),
      )
    else setMode(next)
  }

  function handleKeyDown(event) {
    if (event.key !== 'Escape' || mode === 'closed' || busy) return
    event.stopPropagation()
    setMode('closed')
  }

  return (
    <div className="safety-actions" onKeyDown={handleKeyDown}>
      <SafetyStatus name={other.full_name} blocked={blocked} complaint={complaint} />
      {error && (
        <p className="field-error" role="alert">
          {error}
        </p>
      )}
      <button
        ref={toggleRef}
        type="button"
        className="btn btn-secondary btn-small"
        aria-label={`Diğer işlemler: ${other.full_name}`}
        title="Diğer işlemler"
        aria-expanded={mode !== 'closed'}
        aria-controls={panelId}
        onClick={() => setMode(mode === 'closed' ? 'menu' : 'closed')}
      >
        ⋯
      </button>
      <div id={panelId} className="safety-panel-slot">
        {mode === 'menu' && (
          <SafetyMenu blocked={blocked} complained={Boolean(complaint)} onChoose={choose} />
        )}
        {mode === 'block' && (
          <BlockConfirm
            name={other.full_name}
            hidesFromSearch={appointment.my_role === 'mentee'}
            busy={busy}
            onConfirm={() =>
              run(
                () => blockByAppointment(appointment.id),
                () => onBlocked(other),
              )
            }
            onCancel={() => setMode('closed')}
          />
        )}
        {mode === 'complaint' && (
          <ComplaintForm
            name={other.full_name}
            busy={busy}
            onSubmit={(data) => run(() => createComplaint(appointment.id, data), onComplained)}
            onCancel={() => setMode('closed')}
          />
        )}
      </div>
    </div>
  )
}
