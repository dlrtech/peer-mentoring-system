// Şikâyet kuyruğu (Faz 5, UC-7, sorumlu: Miraç). Sözleşme: docs/api-contract.md §24.
// Sekmeler: Açık / Haklı bulunan / Reddedilen. Liste eskiden yeniye gelir (en uzun bekleyen üstte),
// 20'şer kayıt; "Daha fazla göster" sonrakini ekler. Karar verilen şikâyet "Açık" listesinden çıkar.

import { useEffect, useRef, useState } from 'react'
import {
  adminErrorMessage,
  COMPLAINT_PAGE_SIZE,
  COMPLAINT_STATUSES,
  complaintStatusLabel,
  listComplaints,
} from '../../services/adminApi.js'
import { complaintCategoryLabel, complaintCode } from '../../services/safetyApi.js'
import { ComplaintMessages, DecisionForm } from './ComplaintDetail.jsx'
import { formatWhen } from './formatWhen.js'

const EMPTY_TEXT = {
  open: 'İncelenecek açık şikâyet yok.',
  resolved: 'Haklı bulunan şikâyet yok.',
  dismissed: 'Reddedilen şikâyet yok.',
}

function useComplaintPage(filter, attempt) {
  const [state, setState] = useState({ status: 'loading', items: [], hasMore: false, error: '' })

  useEffect(() => {
    const controller = new AbortController()
    listComplaints(
      { status: filter, limit: COMPLAINT_PAGE_SIZE, offset: 0 },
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
  }, [filter, attempt])

  return [state, setState]
}

const appendNew = (current, incoming) => [
  ...current,
  ...incoming.filter((item) => !current.some((existing) => existing.id === item.id)),
]

function StatusTabs({ filter, counts, onChoose }) {
  return (
    <div className="filter-tabs" role="group" aria-label="Şikâyetleri duruma göre filtrele">
      {COMPLAINT_STATUSES.map(({ value, tab }) => (
        <button
          key={value}
          type="button"
          className="btn btn-secondary btn-small"
          aria-pressed={filter === value}
          onClick={() => onChoose(value)}
        >
          {counts?.[value] === undefined ? tab : `${tab} (${counts[value]})`}
        </button>
      ))}
    </div>
  )
}

function DecisionSummary({ complaint }) {
  const { decision } = complaint
  return (
    <div className="complaint-decision">
      <p>
        <strong>Karar: {complaintStatusLabel(complaint.status)}</strong> ·{' '}
        {decision.decided_by.full_name} ·{' '}
        <time dateTime={decision.decided_at}>{formatWhen(decision.decided_at)}</time>
      </p>
      <p className="message-body">{decision.reason}</p>
    </div>
  )
}

function toggleText(complaint, expanded) {
  if (expanded) return 'Ayrıntıları gizle'
  return complaint.status === 'open' ? 'İncele ve karar ver' : 'Mesajları gör'
}

function ComplaintCard({ complaint, expanded, onToggle, onDecided, onGone }) {
  const code = complaintCode(complaint)
  const detailId = `complaint-${complaint.id}-detail`

  return (
    <li className="card complaint-card" aria-label={`Şikâyet ${code}`}>
      <div className="complaint-card-header">
        <h3 className="complaint-card-title">{code}</h3>
        <span className="badge badge-warning">{complaintCategoryLabel(complaint.category)}</span>
      </div>
      <dl className="request-summary">
        <dt>Şikâyet eden</dt>
        <dd>{complaint.reporter.full_name}</dd>
        <dt>Şikâyet edilen</dt>
        <dd>{complaint.reported_user.full_name}</dd>
        <dt>Randevu</dt>
        <dd>#{complaint.appointment_id}</dd>
        <dt>Tarih</dt>
        <dd>
          <time dateTime={complaint.created_at}>{formatWhen(complaint.created_at)}</time>
        </dd>
      </dl>
      <p className="complaint-description">{complaint.description}</p>
      {complaint.decision && <DecisionSummary complaint={complaint} />}
      <button
        type="button"
        className="btn btn-secondary btn-small"
        aria-expanded={expanded}
        aria-controls={detailId}
        onClick={() => onToggle(complaint.id)}
      >
        {toggleText(complaint, expanded)}
      </button>
      {expanded && (
        <div id={detailId} className="complaint-detail">
          <ComplaintMessages complaint={complaint} />
          {complaint.status === 'open' && (
            <DecisionForm complaint={complaint} onDecided={onDecided} onGone={onGone} />
          )}
        </div>
      )}
    </li>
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

function ComplaintList({ filter, state, openId, loadingMore, handlers }) {
  if (state.status === 'loading') return <p className="text-muted">Şikâyetler yükleniyor…</p>
  if (state.status === 'error') {
    return (
      <div className="alert alert-error" role="alert">
        <p style={{ margin: 0 }}>Şikâyetler yüklenemedi: {state.error}</p>
        <button type="button" className="btn btn-secondary btn-small" onClick={handlers.onRetry}>
          Tekrar dene
        </button>
      </div>
    )
  }
  if (state.items.length === 0) return <p className="text-muted">{EMPTY_TEXT[filter]}</p>
  return (
    <>
      <ul className="complaint-list" aria-label={`${complaintStatusLabel(filter)} şikâyetler`}>
        {state.items.map((complaint) => (
          <ComplaintCard
            key={complaint.id}
            complaint={complaint}
            expanded={openId === complaint.id}
            onToggle={handlers.onToggle}
            onDecided={handlers.onDecided}
            onGone={handlers.onGone}
          />
        ))}
      </ul>
      {state.hasMore && (
        <button
          type="button"
          className="btn btn-secondary btn-block"
          disabled={loadingMore}
          onClick={handlers.onLoadMore}
        >
          {loadingMore ? 'Yükleniyor…' : 'Daha fazla göster'}
        </button>
      )}
    </>
  )
}

// counts: istatistiklerdeki şikâyet sayıları (sekme etiketleri için); onChanged: karar sonrası
// sayıların yenilenmesi için üst bileşene haber verir.
export default function ComplaintQueue({ counts, onChanged }) {
  const [filter, setFilter] = useState('open')
  const [attempt, setAttempt] = useState(0)
  const [state, setState] = useComplaintPage(filter, attempt)
  const [openId, setOpenId] = useState(null)
  const [loadingMore, setLoadingMore] = useState(false)
  const [notice, setNotice] = useState(null)
  const headingRef = useRef(null)
  // Sekme değişince süren istekler eski sekmeye aittir (Tuğba, #73 incelemesi): "Daha fazla
  // göster" isteği iptal edilir, karar yanıtı da yalnız "Açık" listesi görünüyorsa listeden çıkarır.
  const moreRef = useRef(null)
  const filterRef = useRef(filter)
  // Son çizilen liste: karar yanıtı geldiğinde yeni sekmede şikâyetin görünüp görünmediğine bakılır.
  const stateRef = useRef(state)

  useEffect(() => () => moreRef.current?.abort(), [])
  useEffect(() => {
    stateRef.current = state
  })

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
    setOpenId(null)
    showLoading()
    setFilter(key)
  }

  function reload() {
    cancelMore()
    showLoading()
    setAttempt((value) => value + 1)
  }

  // Karar sonrası (ya da şikâyet artık açık değilse) kart listeden çıkar, odak başlığa döner.
  function finish(complaintId, nextNotice) {
    if (filterRef.current === 'open') {
      setState((current) => ({
        ...current,
        items: current.items.filter((item) => item.id !== complaintId),
      }))
    }
    setOpenId(null)
    setNotice(nextNotice)
    headingRef.current?.focus()
    onChanged?.()
  }

  // Karar sürerken sonucun sekmesine geçildiyse (Tuğba, #73): o sekmenin listesi karar kaydedilmeden
  // önce gelmiş olabilir. Şikâyet listede yoksa (ya da liste henüz gelmediyse) ilk sayfa yeniden
  // yüklenir; süren istek de iptal edilir. Liste şikâyeti zaten içeriyorsa dokunulmaz.
  function missingFromTab(updated) {
    if (filterRef.current !== updated.status) return false
    const current = stateRef.current
    return current.status !== 'ready' || !current.items.some((item) => item.id === updated.id)
  }

  function decided(updated) {
    if (missingFromTab(updated)) reload()
    finish(updated.id, {
      type: 'success',
      text: `${complaintCode(updated)} için karar kaydedildi: ${complaintStatusLabel(updated.status)}.`,
    })
  }

  const handlers = {
    onRetry: reload,
    onToggle: (id) => setOpenId((current) => (current === id ? null : id)),
    onDecided: decided,
    // 404 / 409: şikâyet silinmiş ya da başka bir admin karar vermiş.
    onGone: (complaint, message) =>
      finish(complaint.id, { type: 'error', text: `${complaintCode(complaint)}: ${message}` }),
    onLoadMore: handleLoadMore,
  }

  async function handleLoadMore() {
    const controller = new AbortController()
    moreRef.current = controller
    setLoadingMore(true)
    setNotice(null)
    try {
      const page = await listComplaints(
        { status: filter, limit: COMPLAINT_PAGE_SIZE, offset: state.items.length },
        { signal: controller.signal },
      )
      if (controller.signal.aborted) return
      setState((current) => ({
        ...current,
        items: appendNew(current.items, page.items),
        hasMore: page.has_more,
      }))
    } catch (error) {
      if (controller.signal.aborted) return
      setNotice({
        type: 'error',
        text: `Daha fazla şikâyet yüklenemedi: ${adminErrorMessage(error)}`,
      })
    } finally {
      if (moreRef.current === controller) {
        moreRef.current = null
        setLoadingMore(false)
      }
    }
  }

  return (
    <section className="admin-section" aria-labelledby="complaints-heading">
      <h2 id="complaints-heading" ref={headingRef} tabIndex={-1}>
        Şikâyetler
      </h2>
      <p className="text-muted">
        Açık şikâyetler eskiden yeniye sıralanır; en uzun bekleyen en üsttedir.
      </p>
      <StatusTabs filter={filter} counts={counts} onChoose={chooseFilter} />
      <Notice notice={notice} />
      <ComplaintList
        filter={filter}
        state={state}
        openId={openId}
        loadingMore={loadingMore}
        handlers={handlers}
      />
    </section>
  )
}
