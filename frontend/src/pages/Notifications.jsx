// /notifications: bildirim listesi (sorumlu: Miraç). Sözleşme: docs/api-contract.md §16.
// - En yeniden eskiye 20'şer bildirim; "Daha fazla göster" sonraki sayfayı ekler.
// - Okunmamış bildirim vurgulanır; tek tek veya hepsi birden okundu işaretlenir.
// - Menüdeki sayaç UnreadCountContext üzerinden aynı anda güncellenir.

import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { useUnreadCount } from '../notifications/UnreadCountContext.jsx'
import { fullDateTime, relativeTime, typeLabel } from '../services/notificationFormat.js'
import { listNotifications, markAllRead, markRead, PAGE_SIZE } from '../services/notificationApi.js'

const GONE_MESSAGE = 'Bu bildirim artık bulunamadı; listeden kaldırıldı.'

// Tür simgesi (görünüm: Berat). Süs: tür adı zaten metin olarak yazılı, simge aria-hidden.
const TYPE_ICONS = {
  appointment_requested: { icon: '?', tone: 'primary' },
  appointment_approved: { icon: '✓', tone: 'success' },
  appointment_completed: { icon: '★', tone: 'success' },
  appointment_rejected: { icon: '✕', tone: 'muted' },
  appointment_cancelled: { icon: '⊘', tone: 'muted' },
  new_message: { icon: '✉', tone: 'accent' },
}
const typeIcon = (type) => TYPE_ICONS[type] ?? { icon: '•', tone: 'muted' }

// Liste açıkken yeni bildirim gelirse sonraki sayfada bir kayıt tekrar gelebilir (sözleşme §16).
function appendNew(current, incoming) {
  const seen = new Set(current.map((item) => item.id))
  return [...current, ...incoming.filter((item) => !seen.has(item.id))]
}

function useFirstPage() {
  const [state, setState] = useState({ status: 'loading', page: null, error: '' })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    listNotifications({ limit: PAGE_SIZE, offset: 0 }, { signal: controller.signal })
      .then((page) => {
        if (!controller.signal.aborted) setState({ status: 'ready', page, error: '' })
      })
      .catch((error) => {
        // İptal edilen istek (AbortError) sayfa kapandığı için gösterilmez.
        if (controller.signal.aborted) return
        setState({ status: 'error', page: null, error: error.message })
      })
    return () => controller.abort()
  }, [attempt])

  function retry() {
    setState({ status: 'loading', page: null, error: '' })
    setAttempt((value) => value + 1)
  }

  return { ...state, retry }
}

function NotificationItem({ item, pending, focus, onMarkRead }) {
  const ref = useRef(null)
  useEffect(() => {
    if (focus) ref.current?.focus()
  }, [focus])
  const { icon, tone } = typeIcon(item.type)

  return (
    <li
      ref={ref}
      tabIndex={-1}
      className={item.is_read ? 'notification' : 'notification notification-unread'}
    >
      <span className={`notification-icon notification-icon-${tone}`} aria-hidden="true">
        {icon}
      </span>
      <div className="notification-body">
        <p className="notification-meta">
          <span className="badge badge-neutral">{typeLabel(item.type)}</span>{' '}
          <time dateTime={item.created_at} title={fullDateTime(item.created_at)}>
            {relativeTime(item.created_at)}
          </time>
        </p>
        <p className="notification-message">
          {!item.is_read && <span className="visually-hidden">Okunmadı: </span>}
          {item.message}
        </p>
        {item.type === 'appointment_requested' && (
          <Link to="/mentor/randevular" className="notification-link">
            Talebi yanıtla
          </Link>
        )}
        {item.type === 'new_message' && item.appointment_id && (
          <Link to={`/randevular/${item.appointment_id}/mesajlar`} className="notification-link">
            Mesajı gör
          </Link>
        )}
      </div>
      {!item.is_read && (
        <button
          type="button"
          className="btn btn-ghost btn-small notification-mark"
          disabled={pending}
          aria-label={`Okundu işaretle: ${item.message}`}
          onClick={() => onMarkRead(item)}
        >
          {pending ? 'İşaretleniyor…' : 'Okundu işaretle'}
        </button>
      )}
    </li>
  )
}

function NotificationList({ firstPage }) {
  const { unreadCount, refresh, setUnreadCount } = useUnreadCount()
  const [items, setItems] = useState(firstPage.items)
  const [paging, setPaging] = useState({
    hasMore: firstPage.has_more,
    nextOffset: firstPage.offset + firstPage.items.length,
  })
  const [loadingMore, setLoadingMore] = useState(false)
  const [pendingIds, setPendingIds] = useState(() => new Set())
  const [markingAll, setMarkingAll] = useState(false)
  const [notice, setNotice] = useState(null)
  const [focusId, setFocusId] = useState(null)

  function setPending(id, isPending) {
    setPendingIds((current) => {
      const next = new Set(current)
      if (isPending) next.add(id)
      else next.delete(id)
      return next
    })
  }

  async function handleMarkRead(item) {
    setPending(item.id, true)
    setNotice(null)
    try {
      const updated = await markRead(item.id)
      setItems((current) => current.map((entry) => (entry.id === updated.id ? updated : entry)))
      setUnreadCount((value) => Math.max(0, value - 1))
      setFocusId(item.id)
    } catch (error) {
      if (error.status === 404) {
        setItems((current) => current.filter((entry) => entry.id !== item.id))
        setNotice({ type: 'info', text: GONE_MESSAGE })
        refresh()
      } else {
        setNotice({ type: 'error', text: error.message })
      }
    } finally {
      setPending(item.id, false)
    }
  }

  async function handleMarkAll() {
    setMarkingAll(true)
    setNotice(null)
    try {
      const { updated } = await markAllRead()
      setItems((current) => current.map((entry) => ({ ...entry, is_read: true })))
      setUnreadCount(0)
      const text =
        updated > 0
          ? `${updated} bildirim okundu olarak işaretlendi.`
          : 'Okunmamış bildirimin yoktu.'
      setNotice({ type: 'success', text })
    } catch (error) {
      setNotice({ type: 'error', text: error.message })
    } finally {
      setMarkingAll(false)
    }
  }

  async function handleLoadMore() {
    setLoadingMore(true)
    setNotice(null)
    try {
      const page = await listNotifications({ limit: PAGE_SIZE, offset: paging.nextOffset })
      setItems((current) => appendNew(current, page.items))
      setPaging({ hasMore: page.has_more, nextOffset: page.offset + page.items.length })
      setFocusId(page.items[0]?.id ?? null)
    } catch (error) {
      setNotice({ type: 'error', text: `Daha fazla bildirim yüklenemedi: ${error.message}` })
    } finally {
      setLoadingMore(false)
    }
  }

  if (items.length === 0) {
    return (
      <p className="text-muted">
        Henüz bildirimin yok. Randevu talepleri, onaylar ve yeni mesajlar burada görünür.
      </p>
    )
  }

  const unreadShown = items.filter((item) => !item.is_read).length
  const hasUnread = unreadCount > 0 || unreadShown > 0
  const unreadTotal = Math.max(unreadCount, unreadShown)

  return (
    <>
      <div className="notification-toolbar">
        <p className="text-muted">
          {hasUnread ? `${unreadTotal} okunmamış bildirimin var.` : 'Hepsini okudun.'}
        </p>
        <button
          type="button"
          className="btn btn-secondary"
          disabled={markingAll || !hasUnread}
          onClick={handleMarkAll}
        >
          {markingAll ? 'İşaretleniyor…' : 'Tümünü okundu işaretle'}
        </button>
      </div>

      {notice && (
        <div
          className={`alert alert-${notice.type}`}
          role={notice.type === 'error' ? 'alert' : 'status'}
        >
          {notice.text}
        </div>
      )}

      <ul className="notification-list" aria-label="Bildirimler">
        {items.map((item) => (
          <NotificationItem
            key={item.id}
            item={item}
            pending={pendingIds.has(item.id)}
            focus={focusId === item.id}
            onMarkRead={handleMarkRead}
          />
        ))}
      </ul>

      {paging.hasMore && (
        <button
          type="button"
          className="btn btn-secondary btn-block"
          disabled={loadingMore}
          onClick={handleLoadMore}
        >
          {loadingMore ? 'Yükleniyor…' : 'Daha fazla göster'}
        </button>
      )}
    </>
  )
}

export default function Notifications() {
  const { status, page, error, retry } = useFirstPage()
  const { refresh } = useUnreadCount()

  // Sayfa açıldığında menüdeki sayaç da sunucuyla eşitlenir.
  useEffect(() => {
    refresh()
  }, [refresh])

  return (
    <main className="container">
      <h1>Bildirimler</h1>

      {status === 'loading' && <p className="text-muted">Bildirimler yükleniyor…</p>}

      {status === 'error' && (
        <div className="alert alert-error" role="alert">
          <p style={{ margin: 0 }}>Bildirimler yüklenemedi: {error}</p>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            style={{ marginTop: 'var(--space-2)' }}
            onClick={retry}
          >
            Tekrar dene
          </button>
        </div>
      )}

      {status === 'ready' && <NotificationList firstPage={page} />}
    </main>
  )
}
