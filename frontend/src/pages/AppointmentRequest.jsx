// UC-4 Randevu talebi sayfası (sorumlu: Berat). Rota: /mentors/:mentorId/randevu-talebi
// Akış (ekran-akisi-uc4.md): Adım 1 "Seç" → Adım 2 "Kontrol et ve gönder" → Randevularım (T10).
//
// Mentör bilgisi arama kartından (MentorCard) rota durumuyla gelir; başka bir mentörün
// profilini getiren uç nokta henüz yok. Sayfa yenilenirse kullanıcı aramaya yönlendirilir.
//
// Kurallar backend'dedir (api-contract.md §18). Burada yalnızca boş alan ve not uzunluğu
// denetlenir; slot doluysa veya saat çakışıyorsa backend 409 döner ve kullanıcı 1. adıma
// döner, saat listesi yenilenir (A3/A4).

import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate, useParams } from 'react-router-dom'
import RequestSummary from '../components/appointment/RequestSummary.jsx'
import SlotPicker from '../components/appointment/SlotPicker.jsx'
import MentorReviews, { RatingSummary } from '../components/rating/MentorReviews.jsx'
import {
  appointmentErrorMessage,
  createAppointment,
  getAvailableSlots,
  listAppointments,
  REQUEST_NOTE_MAX_LENGTH,
} from '../services/appointmentApi.js'
import { courseLabel } from '../services/mentorApi.js'
import { avatarTone, initials } from '../utils/initials.js'

const ACTIVE_STATUSES = ['pending', 'approved']

// Boş saatler ve öğrencinin aktif randevuları (çakışan saatleri baştan pasif göstermek için).
function useBookingData(mentorId) {
  const [state, setState] = useState({ status: 'loading', slots: [], busySlots: [], error: '' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const options = { signal: controller.signal }
    Promise.all([
      getAvailableSlots(mentorId, options),
      listAppointments({ statuses: ACTIVE_STATUSES, limit: 50 }, options),
    ])
      .then(([slots, mine]) => {
        const busySlots = mine.items.map((item) => item.slot)
        setState({ status: 'ready', slots, busySlots, error: '' })
      })
      .catch((error) => {
        if (error?.name === 'AbortError') return
        setState({
          status: 'error',
          slots: [],
          busySlots: [],
          error: appointmentErrorMessage(error),
        })
      })
    return () => controller.abort()
  }, [mentorId, attempt])

  const reload = useCallback(() => {
    setState((current) => ({ ...current, status: 'loading' }))
    setAttempt((count) => count + 1)
  }, [])

  return { ...state, reload }
}

// Adım değişince başlığa odaklanılır; ekran okuyucu yeni adımı duyurur.
function useFocusOnChange(key) {
  const ref = useRef(null)
  const first = useRef(true)
  useEffect(() => {
    if (first.current) {
      first.current = false
      return
    }
    ref.current?.focus()
  }, [key])
  return ref
}

function validate(form) {
  const errors = {}
  if (!form.courseId) errors.courseId = 'Bir ders seç.'
  if (!form.slotId) errors.slotId = 'Bir saat seç.'
  if (form.note.trim().length > REQUEST_NOTE_MAX_LENGTH) {
    errors.note = `Not en fazla ${REQUEST_NOTE_MAX_LENGTH} karakter olabilir.`
  }
  return errors
}

const FIELD_IDS = { courseId: 'course', slotId: 'slot-options', note: 'note' }

function focusFirstError(errors) {
  const field = Object.keys(FIELD_IDS).find((key) => errors[key])
  const element = document.getElementById(FIELD_IDS[field])
  const target = field === 'slotId' ? element?.querySelector('input:not(:disabled)') : element
  target?.focus()
}

// T14: bildirim cümlesi 2. adımda bilgi kutusunda yer aldığı için kartta yalnızca 1. adımda görünür.
function MentorAside({ mentor, showHint }) {
  return (
    <aside className="card booking-aside" aria-label="Mentör">
      <div className="booking-aside-head">
        <span
          className={`avatar avatar-large avatar-${avatarTone(mentor.mentor_id)}`}
          aria-hidden="true"
        >
          {initials(mentor.full_name)}
        </span>
        <div>
          <h2 className="booking-aside-name">{mentor.full_name}</h2>
          {mentor.department && <p className="booking-aside-department">{mentor.department}</p>}
        </div>
      </div>
      <RatingSummary mentor={mentor} />
      {showHint && (
        <p className="text-muted booking-aside-hint">
          Mentör talebini onayladığında bildirim alırsın.
        </p>
      )}
    </aside>
  )
}

// Talebin yolu: bu sayfadaki iki adım ve sonrasında mentörün onayı.
// Görsel bir özet; ekran okuyucu adımı odaklanan başlıktan duyar.
const FLOW_STEPS = [
  { key: 'select', label: 'Ders ve saat seç' },
  { key: 'review', label: 'Kontrol et ve gönder' },
  { key: 'approval', label: 'Mentör onaylar' },
]

function BookingSteps({ step }) {
  const current = FLOW_STEPS.findIndex((item) => item.key === step)
  return (
    <ol className="booking-steps" aria-label="Talep adımları">
      {FLOW_STEPS.map((item, index) => {
        let state = 'upcoming'
        if (index < current) state = 'done'
        else if (index === current) state = 'current'
        return (
          <li
            key={item.key}
            className="booking-step"
            data-state={state}
            aria-current={state === 'current' ? 'step' : undefined}
          >
            <span className="booking-step-marker" aria-hidden="true">
              {state === 'done' ? '✓' : index + 1}
            </span>
            <span className="booking-step-label">{item.label}</span>
          </li>
        )
      })}
    </ol>
  )
}

function SlotSection({ data, form, error, onSlotChange }) {
  if (data.status === 'loading') return <p role="status">Boş saatler yükleniyor…</p>
  if (data.status === 'error') {
    return (
      <div className="alert alert-error" role="alert">
        <p>{data.error}</p>
        <button type="button" className="btn btn-secondary" onClick={data.reload}>
          Tekrar dene
        </button>
      </div>
    )
  }
  if (data.slots.length === 0) {
    return (
      <div className="alert alert-info">
        <p>Bu mentörün şu anda boş saati yok.</p>
        <Link to="/mentor/search">Diğer mentörlere bak</Link>
      </div>
    )
  }
  return (
    <SlotPicker
      slots={data.slots}
      busySlots={data.busySlots}
      value={form.slotId}
      onChange={onSlotChange}
      error={error}
    />
  )
}

function SelectStep({ mentor, data, form, setForm, notice, onNext }) {
  const [errors, setErrors] = useState({})
  const update = (field, value) => setForm((current) => ({ ...current, [field]: value }))

  function handleSubmit(event) {
    event.preventDefault()
    const found = validate(form)
    setErrors(found)
    if (Object.keys(found).length > 0) {
      focusFirstError(found)
      return
    }
    onNext()
  }

  return (
    <form onSubmit={handleSubmit} noValidate>
      {notice && (
        <div className="alert alert-warning" role="alert">
          {notice} Lütfen başka bir saat seç.
        </div>
      )}

      <div className="field">
        <label htmlFor="course">Ders</label>
        <select
          id="course"
          value={form.courseId}
          onChange={(event) => update('courseId', event.target.value)}
          aria-invalid={errors.courseId ? 'true' : undefined}
          aria-describedby={errors.courseId ? 'course-error' : undefined}
        >
          <option value="">Ders seç</option>
          {mentor.courses.map((course) => (
            <option key={course.id} value={course.id}>
              {courseLabel(course)}
            </option>
          ))}
        </select>
        {errors.courseId && (
          <p id="course-error" className="field-error">
            {errors.courseId}
          </p>
        )}
      </div>

      <SlotSection
        data={data}
        form={form}
        error={errors.slotId}
        onSlotChange={(slotId) => update('slotId', slotId)}
      />

      <div className="field">
        <label htmlFor="note">Mentöre not (isteğe bağlı)</label>
        <textarea
          id="note"
          rows={3}
          maxLength={REQUEST_NOTE_MAX_LENGTH}
          value={form.note}
          onChange={(event) => update('note', event.target.value)}
          aria-invalid={errors.note ? 'true' : undefined}
          aria-describedby="note-count"
        />
        <p id="note-count" className="text-muted note-count">
          {form.note.length} / {REQUEST_NOTE_MAX_LENGTH}
        </p>
        {errors.note && <p className="field-error">{errors.note}</p>}
      </div>

      <div className="booking-actions">
        <button type="submit" className="btn btn-primary">
          Devam
        </button>
      </div>
    </form>
  )
}

function ReviewStep({ mentor, course, slot, form, onEdit, onCreated, onConflict }) {
  const [submitting, setSubmitting] = useState(false)
  const [error, setError] = useState('')
  const sending = useRef(false) // çift tıklamada ikinci isteği engeller (T6)

  async function handleSubmit() {
    if (sending.current) return
    sending.current = true
    setSubmitting(true)
    setError('')
    try {
      const appointment = await createAppointment({
        slotId: slot.id,
        courseId: course.id,
        requestNote: form.note,
      })
      onCreated(appointment)
    } catch (err) {
      sending.current = false
      setSubmitting(false)
      // Slot dolmuş/kaldırılmış veya saat çakışıyor: 1. adıma dönülür, liste yenilenir.
      if (err?.status === 409 || err?.status === 404) onConflict(appointmentErrorMessage(err))
      else setError(appointmentErrorMessage(err))
    }
  }

  return (
    <>
      <RequestSummary mentorName={mentor.full_name} course={course} slot={slot} note={form.note} />
      <div className="alert alert-info">
        Talebin mentöre gönderilecek ve “Onay Bekliyor” olarak görünecek. Mentör onayladığında
        bildirim alırsın.
      </div>
      {error && (
        <div className="alert alert-error" role="alert">
          {error}
        </div>
      )}
      <div className="booking-actions">
        <button type="button" className="btn btn-secondary" onClick={onEdit} disabled={submitting}>
          Düzenle
        </button>
        <button
          type="button"
          className="btn btn-primary"
          onClick={handleSubmit}
          disabled={submitting}
        >
          {submitting ? 'Gönderiliyor…' : 'Talebi gönder'}
        </button>
      </div>
    </>
  )
}

const STEP_TITLES = {
  select: 'Adım 1 / 2 · Ders ve saat seç',
  review: 'Adım 2 / 2 · Kontrol et ve gönder',
}

function RequestFlow({ mentor }) {
  const data = useBookingData(mentor.mentor_id)
  const [form, setForm] = useState(() => ({
    courseId: mentor.courses.length === 1 ? String(mentor.courses[0].id) : '',
    slotId: null,
    note: '',
  }))
  const [step, setStep] = useState('select')
  const [notice, setNotice] = useState('')
  const navigate = useNavigate()
  const headingRef = useFocusOnChange(`${step}:${notice}`)

  const course = mentor.courses.find((item) => String(item.id) === String(form.courseId))
  const slot = data.slots.find((item) => item.id === form.slotId)

  function handleConflict(message) {
    setNotice(message)
    setForm((current) => ({ ...current, slotId: null }))
    data.reload()
    setStep('select')
  }

  // T10: başarıdan sonra Randevularım'a gidilir; orada bildirim ve vurgulu kart gösterilir.
  function handleCreated(appointment) {
    navigate('/randevularim', { state: { createdId: appointment.id } })
  }

  return (
    <>
      <BookingSteps step={step} />
      <div className="booking-layout">
        <section className="card booking-main">
          <h2 ref={headingRef} tabIndex={-1} className="booking-step-title">
            {STEP_TITLES[step]}
          </h2>
          {step === 'select' && (
            <SelectStep
              mentor={mentor}
              data={data}
              form={form}
              setForm={setForm}
              notice={notice}
              onNext={() => {
                setNotice('')
                setStep('review')
              }}
            />
          )}
          {step === 'review' && (
            <ReviewStep
              mentor={mentor}
              course={course}
              slot={slot}
              form={form}
              onEdit={() => setStep('select')}
              onCreated={handleCreated}
              onConflict={handleConflict}
            />
          )}
        </section>
        <MentorAside mentor={mentor} showHint={step === 'select'} />
        <MentorReviews mentor={mentor} />
      </div>
    </>
  )
}

function MissingMentor() {
  return (
    <>
      <p>Mentör bilgisi bulunamadı. Randevu talebine arama sonuçlarından başlayabilirsin.</p>
      <Link to="/mentor/search" className="btn btn-primary">
        Mentör ara
      </Link>
    </>
  )
}

export default function AppointmentRequest() {
  const { mentorId } = useParams()
  const mentor = useLocation().state?.mentor
  const valid = mentor && String(mentor.mentor_id) === mentorId

  return (
    <main className="container">
      <p>
        <Link to="/mentor/search">← Aramaya dön</Link>
      </p>
      <h1>Randevu talebi</h1>
      {valid ? <RequestFlow mentor={mentor} /> : <MissingMentor />}
    </main>
  )
}
