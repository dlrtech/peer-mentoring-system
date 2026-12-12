// Giriş yapmış kullanıcının ana sayfası (sorumlu: Berat).
// Üstte sıradaki onaylı randevu, altında yapılacaklar (yanıt bekleyen talepler, okunmamış
// bildirimler), en altta iki yol: Ders al / Ders ver.
// İstek: GET /appointments?role=all&status=pending,approved (starts_at'e göre artan, §18),
// has_more bitene kadar sayfa sayfa. Randevu uçları doğrulanmış hesap ister (403); doğrulanmamış
// hesapta istek atılmaz, randevu kartı çizilmez (yalnız doğrulama uyarısı görünür).
// İstek başarısız olursa sayfa yine çalışır; yalnız randevu kartı hata metni gösterir.

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../../auth/AuthContext.jsx'
import { useUnreadCount } from '../../notifications/UnreadCountContext.jsx'
import { appointmentErrorMessage, listAppointments } from '../../services/appointmentApi.js'
import { courseLabel } from '../../services/mentorApi.js'
import { counterpart } from '../../services/safetyApi.js'
import { formatDateParts, formatDay, formatTimeRange } from '../../utils/dateTime.js'
import { collectPages, summarize } from './summary.js'
import VerificationNotice from '../VerificationNotice.jsx'

const PAGE_SIZE = 50 // API'nin izin verdiği en büyük sayfa (§18)
const MAX_PAGES = 10 // en fazla 500 açık randevu

function useAppointmentSummary(enabled) {
  const [state, setState] = useState({ status: 'loading', summary: null, error: '' })

  useEffect(() => {
    if (!enabled) return undefined
    const controller = new AbortController()
    const fetchPage = (page) =>
      listAppointments(
        {
          role: 'all',
          statuses: ['pending', 'approved'],
          limit: PAGE_SIZE,
          offset: page * PAGE_SIZE,
        },
        { signal: controller.signal },
      )
    collectPages(fetchPage, MAX_PAGES)
      .then((items) => setState({ status: 'ready', summary: summarize(items), error: '' }))
      .catch((error) => {
        if (error?.name === 'AbortError') return
        setState({ status: 'error', summary: null, error: appointmentErrorMessage(error) })
      })
    return () => controller.abort()
  }, [enabled])

  return state
}

function NextAppointment({ appointment }) {
  const { day, month, weekday } = formatDateParts(appointment.slot.starts_at)
  const other = counterpart(appointment)
  const withText =
    appointment.my_role === 'mentee'
      ? `Mentörün: ${other.full_name}`
      : `Öğrencin: ${other.full_name}`
  const link =
    appointment.my_role === 'mentee'
      ? { to: '/randevularim', text: 'Randevularım' }
      : { to: '/mentor/randevular', text: 'Mentör takvimi' }

  return (
    <div className="next-appointment">
      <p className="date-leaf" aria-hidden="true">
        <span className="date-leaf-month">{month}</span>
        <span className="date-leaf-day">{day}</span>
        <span className="date-leaf-weekday">{weekday}</span>
      </p>
      <div className="next-appointment-body">
        <p className="next-appointment-when">
          {formatDay(appointment.slot.starts_at)},{' '}
          {formatTimeRange(appointment.slot.starts_at, appointment.slot.ends_at)}
        </p>
        <p className="next-appointment-course">{courseLabel(appointment.course)}</p>
        <p className="text-muted">{withText}</p>
      </div>
      <Link to={link.to} className="btn btn-secondary next-appointment-link">
        {link.text}
      </Link>
    </div>
  )
}

function NextAppointmentPanel({ status, summary, error }) {
  let body
  if (status === 'loading') {
    body = <p className="text-muted">Randevuların yükleniyor…</p>
  } else if (status === 'error') {
    body = <p className="text-muted">Randevular şu an gösterilemiyor. {error}</p>
  } else if (summary.next) {
    body = <NextAppointment appointment={summary.next} />
  } else {
    body = (
      <div className="next-empty">
        <p>Onaylanmış yaklaşan bir randevun yok.</p>
        <Link to="/mentor/search" className="btn btn-primary">
          Mentor ara
        </Link>
      </div>
    )
  }

  return (
    <section
      className="card dashboard-next"
      aria-labelledby="next-title"
      aria-busy={status === 'loading'}
    >
      <h2 id="next-title">Sıradaki randevun</h2>
      {body}
    </section>
  )
}

// Yalnız sıfırdan büyük sayılar gösterilir; hiçbiri yoksa bölüm hiç çizilmez.
function TodoList({ summary, unreadCount }) {
  const todos = [
    summary?.toAnswer > 0 && {
      to: '/mentor/randevular',
      count: summary.toAnswer,
      text: 'talep yanıtını bekliyor',
    },
    summary?.waiting > 0 && {
      to: '/randevularim',
      count: summary.waiting,
      text: 'talebin mentör onayı bekliyor',
    },
    unreadCount > 0 && {
      to: '/notifications',
      count: unreadCount,
      text: 'okunmamış bildirimin var',
    },
  ].filter(Boolean)

  if (todos.length === 0) return null

  return (
    <section className="dashboard-todos" aria-labelledby="todo-title">
      <h2 id="todo-title" className="visually-hidden">
        Seni bekleyenler
      </h2>
      <ul className="todo-list">
        {todos.map((todo) => (
          <li key={todo.to}>
            <Link to={todo.to} className="todo">
              <span className="todo-count">{todo.count}</span> <span>{todo.text}</span>
            </Link>
          </li>
        ))}
      </ul>
    </section>
  )
}

export default function Dashboard() {
  const { user } = useAuth()
  const { unreadCount } = useUnreadCount()
  const verified = user.is_verified === true
  const appointments = useAppointmentSummary(verified)
  const firstName = (user.full_name || '').trim().split(/\s+/)[0] || user.email

  return (
    <main className="container dashboard">
      <h1>Merhaba, {firstName}</h1>
      <VerificationNotice />

      {verified && <NextAppointmentPanel {...appointments} />}
      <TodoList summary={appointments.summary} unreadCount={unreadCount} />

      <div className="choice-grid">
        <section className="card choice-card choice-learn" aria-labelledby="choice-learn">
          <h2 id="choice-learn">Ders al</h2>
          <p className="text-muted">Zorlandığın dersin adını yaz, o dersi veren akranlarını bul.</p>
          <Link to="/mentor/search" className="btn btn-primary">
            Mentor ara
          </Link>
        </section>

        <section className="card choice-card choice-teach" aria-labelledby="choice-teach">
          <h2 id="choice-teach">Ders ver</h2>
          <p className="text-muted">
            Mentor profilini oluştur, verebileceğin dersleri ekle; diğer öğrenciler seni aramada
            bulsun.
          </p>
          <Link to="/mentor/profile" className="btn btn-primary">
            Mentor profilime git
          </Link>
        </section>
      </div>
    </main>
  )
}
