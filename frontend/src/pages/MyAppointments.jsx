// UC-4 Randevularım sayfası (sorumlu: Berat). Rota: /randevularim
// Öğrencinin (mentee) randevu talepleri; mentör tarafındaki talepler Miraç'ın UC-5 panelindedir.
// Talep gönderildikten sonra buraya yönlendirilir: üstte başarı bildirimi, yeni kart vurgulu,
// odak bildirimde (T10).

import { useEffect, useRef, useState } from 'react'
import { Link, useLocation, useNavigate } from 'react-router-dom'
import AppointmentCard from '../components/appointment/AppointmentCard.jsx'
import useSafetyRecords from '../components/appointment/useSafetyRecords.js'
import { appointmentErrorMessage, listAppointments } from '../services/appointmentApi.js'
import { complaintCode, counterpart } from '../services/safetyApi.js'

const PAGE_SIZE = 20

const FILTERS = [
  { key: 'all', label: 'Tümü', statuses: [], empty: 'Henüz randevun yok.' },
  {
    key: 'pending',
    label: 'Onay Bekliyor',
    statuses: ['pending'],
    empty: 'Onay bekleyen randevun yok.',
  },
  {
    key: 'approved',
    label: 'Onaylandı',
    statuses: ['approved'],
    empty: 'Onaylanmış randevun yok.',
  },
  {
    key: 'past',
    label: 'Geçmiş',
    statuses: ['rejected', 'cancelled', 'completed'],
    empty: 'Geçmiş randevun yok.',
  },
]

// Seçili filtrenin randevuları; "Daha fazla göster" ile sonraki sayfa listeye eklenir.
function useAppointmentList(filter) {
  const [state, setState] = useState({ status: 'loading', items: [], hasMore: false, error: '' })
  const [page, setPage] = useState(0)
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    const query = {
      role: 'mentee',
      statuses: filter.statuses,
      limit: PAGE_SIZE,
      offset: page * PAGE_SIZE,
    }
    listAppointments(query, { signal: controller.signal })
      .then((data) =>
        setState((current) => ({
          status: 'ready',
          items: page === 0 ? data.items : [...current.items, ...data.items],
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
  }, [filter, page, attempt])

  return {
    ...state,
    loadMore: () => {
      setState((current) => ({ ...current, status: 'loading' }))
      setPage((current) => current + 1)
    },
    retry: () => {
      setState((current) => ({ ...current, status: 'loading' }))
      setAttempt((count) => count + 1)
    },
    // Filtre değişince liste sıfırdan yüklenir.
    reset: () => {
      setState({ status: 'loading', items: [], hasMore: false, error: '' })
      setPage(0)
    },
    replaceItem: (updated) =>
      setState((current) => ({
        ...current,
        items: current.items.map((item) => (item.id === updated.id ? updated : item)),
      })),
  }
}

// Talep sayfasından gelen yeni randevu kimliği bir kez okunur, sonra adres durumu temizlenir;
// böylece sayfa yenilenince bildirim tekrar çıkmaz.
function useCreatedFromNavigation() {
  const location = useLocation()
  const navigate = useNavigate()
  const [createdId] = useState(() => location.state?.createdId ?? null)
  useEffect(() => {
    if (location.state?.createdId) navigate(location.pathname, { replace: true, state: null })
  }, [location, navigate])
  return createdId
}

function SuccessNotice() {
  const ref = useRef(null)
  useEffect(() => ref.current?.focus(), [])
  return (
    <div ref={ref} tabIndex={-1} className="alert alert-success" role="status">
      Talebin gönderildi. Mentör onayladığında bildirim alacaksın.
    </div>
  )
}

function FilterBar({ active, onChange }) {
  return (
    <div className="filter-bar" role="group" aria-label="Duruma göre filtrele">
      {FILTERS.map((filter) => (
        <button
          key={filter.key}
          type="button"
          className="day-chip"
          aria-pressed={filter.key === active.key}
          onClick={() => onChange(filter)}
        >
          {filter.label}
        </button>
      ))}
    </div>
  )
}

function AppointmentList({ list, filter, createdId, onCancelled, onReviewed, safetyFor }) {
  if (list.status === 'loading' && list.items.length === 0) {
    return <p role="status">Randevular yükleniyor…</p>
  }
  if (list.status === 'error') {
    return (
      <div className="alert alert-error" role="alert">
        <p>{list.error}</p>
        <button type="button" className="btn btn-secondary" onClick={list.retry}>
          Tekrar dene
        </button>
      </div>
    )
  }
  if (list.items.length === 0) {
    return (
      <div className="empty-state">
        <p>{filter.empty}</p>
        <Link to="/mentor/search" className="btn btn-primary">
          Mentör ara
        </Link>
      </div>
    )
  }
  return (
    <>
      <ul className="appointment-list">
        {list.items.map((appointment) => (
          <li key={appointment.id}>
            <AppointmentCard
              appointment={appointment}
              highlighted={appointment.id === createdId}
              onCancelled={onCancelled}
              onReviewed={onReviewed}
              safety={safetyFor(appointment)}
            />
          </li>
        ))}
      </ul>
      {list.hasMore && (
        <button
          type="button"
          className="btn btn-secondary"
          onClick={list.loadMore}
          disabled={list.status === 'loading'}
        >
          {list.status === 'loading' ? 'Yükleniyor…' : 'Daha fazla göster'}
        </button>
      )}
    </>
  )
}

export default function MyAppointments() {
  const createdId = useCreatedFromNavigation()
  const [filter, setFilter] = useState(FILTERS[0])
  const list = useAppointmentList(filter)
  const [announcement, setAnnouncement] = useState('')
  const safety = useSafetyRecords()

  function changeFilter(next) {
    if (next.key === filter.key) return
    list.reset()
    setFilter(next)
  }

  function handleCancelled(updated) {
    list.replaceItem(updated)
    setAnnouncement('Randevu iptal edildi.')
  }

  // alreadyReviewed: 409 sonrası kart yenilendi; kullanıcının puanı bu istekle kaydedilmedi.
  function handleReviewed(updated, { alreadyReviewed = false } = {}) {
    list.replaceItem(updated)
    setAnnouncement(
      alreadyReviewed
        ? 'Bu randevu zaten değerlendirilmiş.'
        : 'Değerlendirmen gönderildi. Teşekkürler!',
    )
  }

  // "⋯" menüsü (Şikâyet et / Engelle): sonuçlar ekran okuyucuya da duyurulur.
  const safetyFor = (appointment) => ({
    blocked: safety.isBlocked(counterpart(appointment).id),
    complaint: safety.complaintFor(appointment.id),
    onBlocked: (user) => {
      safety.markBlocked(user.id)
      setAnnouncement(`${user.full_name} engellendi.`)
    },
    onUnblocked: (user) => {
      safety.markUnblocked(user.id)
      setAnnouncement(`${user.full_name} için engel kaldırıldı.`)
    },
    onComplained: (complaint) => {
      safety.addComplaint(complaint)
      setAnnouncement(`Şikâyetin alındı. Kodun: ${complaintCode(complaint)}.`)
    },
  })

  return (
    <main className="container">
      <h1>Randevularım</h1>
      {createdId && <SuccessNotice />}
      <FilterBar active={filter} onChange={changeFilter} />
      <p className="visually-hidden" role="status">
        {announcement}
      </p>
      <AppointmentList
        list={list}
        filter={filter}
        createdId={createdId}
        onCancelled={handleCancelled}
        onReviewed={handleReviewed}
        safetyFor={safetyFor}
      />
    </main>
  )
}
