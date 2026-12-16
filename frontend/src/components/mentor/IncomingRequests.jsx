// Mentöre gelen randevu talepleri (sorumlu: Miraç). Sözleşme: docs/api-contract.md §18.
// Sekmeler: Onay bekleyen / Onaylanan / Geçmiş. İşlem sonrası kart, sekmeye artık uymuyorsa listeden çıkar.
// Sekme değişince süren "Daha fazla göster" isteği iptal edilir; işlem yanıtı o an açık sekmeye göre uygulanır.

import { useEffect, useRef, useState } from 'react'
import { useLocation } from 'react-router-dom'
import {
  actOnRequest,
  detailMessage,
  listRequests,
  PAGE_SIZE,
  REQUEST_FILTERS,
} from '../../services/mentorAppointmentApi.js'
import { actionDoneMessage } from '../../services/slotRules.js'
import RequestCard from './RequestCard.jsx'

const EMPTY_TEXT = {
  pending:
    'Onay bekleyen talep yok. Öğrenciler uygun saatlerinden talep gönderince burada görünür.',
  approved: 'Onaylanmış, yaklaşan randevun yok.',
  past: 'Geçmiş randevun yok.',
}

function useRequestPage(filter, attempt) {
  const [state, setState] = useState({ status: 'loading', items: [], hasMore: false, error: '' })

  useEffect(() => {
    const controller = new AbortController()
    const { statuses } = REQUEST_FILTERS[filter]
    listRequests({ statuses, limit: PAGE_SIZE, offset: 0 }, { signal: controller.signal })
      .then((page) => {
        if (controller.signal.aborted) return
        setState({ status: 'ready', items: page.items, hasMore: page.has_more, error: '' })
      })
      .catch((error) => {
        if (controller.signal.aborted) return
        setState({ status: 'error', items: [], hasMore: false, error: detailMessage(error) })
      })
    return () => controller.abort()
  }, [filter, attempt])

  return [state, setState]
}

function FilterTabs({ filter, onChoose }) {
  return (
    <div className="filter-tabs" role="group" aria-label="Talepleri filtrele">
      {Object.entries(REQUEST_FILTERS).map(([key, { label }]) => (
        <button
          key={key}
          type="button"
          className="btn btn-secondary btn-small"
          aria-pressed={filter === key}
          onClick={() => onChoose(key)}
        >
          {label}
        </button>
      ))}
    </div>
  )
}

function Notice({ notice }) {
  if (!notice) return null
  return (
    <div
      className={`alert alert-${notice.type}`}
      role={notice.type === 'error' ? 'alert' : 'status'}
    >
      {notice.text}
    </div>
  )
}

function RequestList({ filter, state, busy, loadingMore, onAction, onRetry, onLoadMore }) {
  if (state.status === 'loading') return <p className="text-muted">Talepler yükleniyor…</p>
  if (state.status === 'error') {
    return (
      <div className="alert alert-error" role="alert">
        <p style={{ margin: 0 }}>Talepler yüklenemedi: {state.error}</p>
        <button type="button" className="btn btn-secondary btn-small" onClick={onRetry}>
          Tekrar dene
        </button>
      </div>
    )
  }
  if (state.items.length === 0) return <p className="text-muted">{EMPTY_TEXT[filter]}</p>
  return (
    <>
      <ul className="request-list" aria-label={REQUEST_FILTERS[filter].label}>
        {state.items.map((appointment) => (
          <RequestCard
            key={appointment.id}
            appointment={appointment}
            busyAction={busy?.id === appointment.id ? busy.action : null}
            onAction={onAction}
          />
        ))}
      </ul>
      {state.hasMore && (
        <button
          type="button"
          className="btn btn-secondary btn-block"
          disabled={loadingMore}
          onClick={onLoadMore}
        >
          {loadingMore ? 'Yükleniyor…' : 'Daha fazla göster'}
        </button>
      )}
    </>
  )
}

export default function IncomingRequests() {
  // "Yeni mesaj" bildiriminden gelindiyse randevunun bulunduğu sekme açılır (Berat, Faz 5).
  const initialFilter = useLocation().state?.requestFilter
  const [filter, setFilter] = useState(REQUEST_FILTERS[initialFilter] ? initialFilter : 'pending')
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useRequestPage(filter, attempt)
  const [busy, setBusy] = useState(null) // { id, action }
  const [loadingMore, setLoadingMore] = useState(false)
  const [notice, setNotice] = useState(null)
  const headingRef = useRef(null)
  const moreRef = useRef(null) // süren "Daha fazla göster" isteğinin AbortController'ı
  const filterRef = useRef(filter) // işlem yanıtı geldiğinde açık olan sekme

  useEffect(() => () => moreRef.current?.abort(), [])

  const showLoading = () => setState((current) => ({ ...current, status: 'loading' }))

  function cancelMore() {
    moreRef.current?.abort()
    moreRef.current = null
    setLoadingMore(false)
  }

  function chooseFilter(key) {
    if (key === filter) return
    cancelMore()
    filterRef.current = key
    setNotice(null)
    showLoading()
    setFilter(key)
  }

  function reload() {
    cancelMore()
    showLoading()
    setAttempt((value) => value + 1)
  }

  async function handleAction(appointment, action) {
    const startFilter = filterRef.current
    setBusy({ id: appointment.id, action })
    setNotice(null)
    try {
      const updated = await actOnRequest(appointment.id, action)
      const keep = REQUEST_FILTERS[filterRef.current].statuses.includes(updated.status)
      if (keep && filterRef.current !== startFilter) {
        // Sekme işlem sürerken değişti: açık listenin isteği işlemden önce sonuçlanmış olabilir,
        // kart listede olmayabilir. Liste yeniden yüklenir (süren ilk istek de iptal edilir).
        reload()
      } else {
        setState((current) => ({
          ...current,
          items: keep
            ? current.items.map((item) => (item.id === updated.id ? updated : item))
            : current.items.filter((item) => item.id !== updated.id),
        }))
      }
      setNotice({ type: 'success', text: actionDoneMessage(action, updated) })
      headingRef.current?.focus()
    } catch (error) {
      setNotice({ type: 'error', text: detailMessage(error) })
      // Durum başka yerde değişmiş olabilir (409) ya da randevu artık yok (404): liste yenilenir.
      if (error.status === 409 || error.status === 404) reload()
    } finally {
      setBusy(null)
    }
  }

  async function handleLoadMore() {
    const controller = new AbortController()
    moreRef.current = controller
    setLoadingMore(true)
    try {
      const { statuses } = REQUEST_FILTERS[filter]
      const next = await listRequests(
        { statuses, limit: PAGE_SIZE, offset: state.items.length },
        { signal: controller.signal },
      )
      if (controller.signal.aborted) return
      setState((current) => ({
        ...current,
        items: [
          ...current.items,
          ...next.items.filter((n) => !current.items.some((c) => c.id === n.id)),
        ],
        hasMore: next.has_more,
      }))
    } catch (error) {
      if (controller.signal.aborted) return
      setNotice({ type: 'error', text: `Daha fazla talep yüklenemedi: ${detailMessage(error)}` })
    } finally {
      if (moreRef.current === controller) {
        moreRef.current = null
        setLoadingMore(false)
      }
    }
  }

  return (
    <section className="card" aria-labelledby="requests-heading">
      <h2 id="requests-heading" ref={headingRef} tabIndex={-1}>
        Gelen talepler
      </h2>
      <FilterTabs filter={filter} onChoose={chooseFilter} />
      <Notice notice={notice} />
      <RequestList
        filter={filter}
        state={state}
        busy={busy}
        loadingMore={loadingMore}
        onAction={handleAction}
        onRetry={reload}
        onLoadMore={handleLoadMore}
      />
    </section>
  )
}
