// Randevu kartındaki mesaj bölümü (Faz 5, sorumlu: Berat). Sözleşme: api-contract.md §19.
// Kapalı başlar; açılınca mesajlar yüklenir. Gönderme formu yalnız allowed_actions içinde
// "message" varsa çizilir, yoksa bölüm salt okunurdur. Kart hem öğrenci hem mentör ekranında
// kullanılabilsin diye karşı tarafın adı mesajın kendisinden (sender) okunur.

import { useEffect, useId, useRef, useState } from 'react'
import {
  canSendMessage,
  listAllMessages,
  MESSAGE_MAX_LENGTH,
  messageErrorMessage,
  messageProblem,
  readOnlyReason,
  sendMessage,
} from '../../services/messageApi.js'
import { formatDay, formatTime } from '../../utils/dateTime.js'

function MessageItem({ message }) {
  return (
    <li className="message" data-mine={message.is_mine || undefined}>
      <p className="message-meta">
        <span className="message-sender">{message.is_mine ? 'Sen' : message.sender.full_name}</span>
        <time dateTime={message.created_at}>
          {formatDay(message.created_at)} {formatTime(message.created_at)}
        </time>
      </p>
      <p className="message-body">{message.body}</p>
    </li>
  )
}

function MessageForm({ appointmentId, onSent }) {
  const [text, setText] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const inputRef = useRef(null)
  const ids = useId()

  async function submit() {
    const problem = messageProblem(text)
    if (problem) {
      setError(problem)
      inputRef.current?.focus()
      return
    }
    setBusy(true)
    setError('')
    try {
      onSent(await sendMessage(appointmentId, text))
      setText('')
    } catch (failure) {
      setError(messageErrorMessage(failure))
    } finally {
      setBusy(false)
      inputRef.current?.focus()
    }
  }

  function handleKeyDown(event) {
    // Ctrl/Cmd + Enter gönderir; düz Enter yeni satır açar.
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault()
      submit()
    }
  }

  return (
    <form
      className="message-form"
      noValidate
      onSubmit={(event) => {
        event.preventDefault()
        submit()
      }}
    >
      <label htmlFor={`${ids}-text`}>Mesajın</label>
      <textarea
        ref={inputRef}
        id={`${ids}-text`}
        rows={2}
        maxLength={MESSAGE_MAX_LENGTH}
        value={text}
        onChange={(event) => setText(event.target.value)}
        onKeyDown={handleKeyDown}
        aria-invalid={error ? 'true' : undefined}
        aria-describedby={`${ids}-hint${error ? ` ${ids}-error` : ''}`}
      />
      <div className="message-form-row">
        <p id={`${ids}-hint`} className="text-muted message-hint">
          {text.length} / {MESSAGE_MAX_LENGTH} · Ctrl + Enter ile gönder
        </p>
        <button type="submit" className="btn btn-primary btn-small" disabled={busy}>
          {busy ? 'Gönderiliyor…' : 'Gönder'}
        </button>
      </div>
      {error && (
        <p id={`${ids}-error`} className="field-error" role="alert">
          {error}
        </p>
      )}
    </form>
  )
}

function ThreadBody({ appointment }) {
  const [messages, setMessages] = useState(null)
  // Sunucudan sırayla okunan mesaj sayısı: "Daha fazla" bu konumdan devam eder. Bu arada
  // gönderilen mesajlar listenin sonunda durur, sayıya katılmaz.
  const [loadedCount, setLoadedCount] = useState(0)
  const [hasMore, setHasMore] = useState(false)
  const [loadingMore, setLoadingMore] = useState(false)
  const [moreError, setMoreError] = useState('')
  const [loadError, setLoadError] = useState('')
  const [reload, setReload] = useState(0)
  const [announce, setAnnounce] = useState('')
  const moreController = useRef(null)
  const canSend = canSendMessage(appointment)

  useEffect(() => {
    const controller = new AbortController()
    listAllMessages(appointment.id, { signal: controller.signal })
      .then((page) => {
        setMessages(page.items)
        setLoadedCount(page.items.length)
        setHasMore(page.hasMore)
        setLoadError('')
      })
      .catch((failure) => {
        if (failure?.name !== 'AbortError') setLoadError(messageErrorMessage(failure))
      })
    return () => {
      controller.abort()
      moreController.current?.abort()
    }
  }, [appointment.id, reload])

  function handleSent(message) {
    setMessages((current) => [...(current ?? []), message])
    setAnnounce('Mesajın gönderildi.')
  }

  async function loadMore() {
    const controller = new AbortController()
    moreController.current = controller
    setLoadingMore(true)
    setMoreError('')
    try {
      const page = await listAllMessages(appointment.id, { signal: controller.signal }, loadedCount)
      const fetched = new Set(page.items.map((message) => message.id))
      setMessages((current) => [
        ...current.slice(0, loadedCount),
        ...page.items,
        // Yeni sayfada gelen, bu arada kendi gönderdiğimiz mesajlar iki kez görünmesin.
        ...current.slice(loadedCount).filter((message) => !fetched.has(message.id)),
      ])
      setLoadedCount((count) => count + page.items.length)
      setHasMore(page.hasMore)
      setAnnounce(`${page.items.length} mesaj daha yüklendi.`)
    } catch (failure) {
      if (failure?.name !== 'AbortError') setMoreError(messageErrorMessage(failure))
    } finally {
      if (!controller.signal.aborted) setLoadingMore(false)
    }
  }

  const emptyText = canSend
    ? 'Henüz mesaj yok. Randevu öncesi sorularını buradan yazabilirsin.'
    : 'Bu randevuda mesaj yok.'

  return (
    <>
      {loadError && (
        <div className="message-load-error" role="alert">
          <p className="field-error">{loadError}</p>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={() => {
              setLoadError('')
              setReload((value) => value + 1)
            }}
          >
            Tekrar dene
          </button>
        </div>
      )}
      {!loadError && messages === null && <p className="text-muted">Mesajlar yükleniyor…</p>}
      {messages !== null &&
        (messages.length === 0 ? (
          <p className="text-muted message-empty">{emptyText}</p>
        ) : (
          <ol className="message-list" aria-label="Mesajlar">
            {messages.map((message) => (
              <MessageItem key={message.id} message={message} />
            ))}
          </ol>
        ))}
      {messages !== null && hasMore && (
        <div className="message-more">
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={loadMore}
            disabled={loadingMore}
          >
            {loadingMore ? 'Mesajlar yükleniyor…' : 'Daha fazla mesaj yükle'}
          </button>
          {moreError && (
            <p className="field-error" role="alert">
              {moreError}
            </p>
          )}
        </div>
      )}
      <p className="visually-hidden" role="status">
        {announce}
      </p>
      {canSend ? (
        <MessageForm appointmentId={appointment.id} onSent={handleSent} />
      ) : (
        <p className="text-muted message-readonly">{readOnlyReason(appointment)}</p>
      )}
    </>
  )
}

// defaultOpen: "Yeni mesaj" bildiriminden gelindiyse bölüm açık başlar ve görünür alana kayar.
export default function MessageThread({ appointment, defaultOpen = false }) {
  const [open, setOpen] = useState(defaultOpen)
  const panelId = useId()
  const sectionRef = useRef(null)
  const toggleRef = useRef(null)

  useEffect(() => {
    if (!defaultOpen) return
    sectionRef.current?.scrollIntoView?.({ block: 'start' })
    toggleRef.current?.focus()
  }, [defaultOpen])

  return (
    <section ref={sectionRef} className="message-thread">
      <button
        ref={toggleRef}
        type="button"
        className="btn btn-secondary btn-small"
        aria-expanded={open}
        aria-controls={panelId}
        onClick={() => setOpen((value) => !value)}
      >
        {open ? 'Mesajları gizle' : 'Mesajlar'}
      </button>
      {open && (
        <div id={panelId} className="message-panel">
          <ThreadBody appointment={appointment} />
        </div>
      )}
    </section>
  )
}
