// "Hesabın doğrulanmadı" uyarısı + doğrulama e-postasını yeniden gönderme (sorumlu: Berat).
// POST /auth/resend-verification:
//   200 → gönderildi; 409 → zaten doğrulanmış; 429 → beklemek gerekiyor (Retry-After, saniye).
// Backend iki gönderim arasında en az 60 sn bekletir; buton bu süre boyunca kapalı kalır.

import { useEffect, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthContext.jsx'
import { formatWait } from '../services/api.js'
import { resendVerification } from '../services/authApi.js'

const DEFAULT_WAIT_SECONDS = 60
const REFRESH_MIN_INTERVAL_MS = 3000

// Kullanıcı sekmeye geri dönünce (ör. e-postadaki bağlantıyı başka sekmede açıp doğruladıktan
// sonra) kullanıcı bilgisini yeniler; doğrulandıysa uyarı kendiliğinden kalkar.
// focus ve visibilitychange çoğu zaman birlikte geldiği için istekler 3 sn'de bire sınırlanır.
function useRefreshOnReturn(active, refreshUser) {
  const lastRefresh = useRef(0)

  useEffect(() => {
    if (!active) return undefined
    const handleReturn = () => {
      if (document.visibilityState !== 'visible') return
      if (Date.now() - lastRefresh.current < REFRESH_MIN_INTERVAL_MS) return
      lastRefresh.current = Date.now()
      refreshUser().catch(() => {})
    }
    document.addEventListener('visibilitychange', handleReturn)
    window.addEventListener('focus', handleReturn)
    return () => {
      document.removeEventListener('visibilitychange', handleReturn)
      window.removeEventListener('focus', handleReturn)
    }
  }, [active, refreshUser])
}

// 429 için bekleme süresi ve gösterilecek mesaj.
function tooManyRequestsState(error) {
  return {
    wait: error.retryAfter ?? DEFAULT_WAIT_SECONDS,
    text: error.retryAfter
      ? error.message
      : 'Kısa süre önce bir doğrulama e-postası gönderildi. Lütfen biraz bekleyip tekrar dene.',
  }
}

export default function VerificationNotice() {
  const { user, refreshUser } = useAuth()
  const [sending, setSending] = useState(false)
  const [message, setMessage] = useState(null) // { type: 'success' | 'error', text }
  const [waitSeconds, setWaitSeconds] = useState(0)

  // Geri sayım
  useEffect(() => {
    if (waitSeconds <= 0) return undefined
    const timer = setTimeout(() => setWaitSeconds((value) => value - 1), 1000)
    return () => clearTimeout(timer)
  }, [waitSeconds])

  const isUnverified = user?.is_verified === false
  useRefreshOnReturn(isUnverified, refreshUser)

  // Doğrulama durumu bilinmiyorsa (null) veya doğrulanmışsa uyarı gösterilmez.
  if (!isUnverified) return null

  // 409: hesap bu arada doğrulanmış (ör. başka sekmede). Bilgi yenilenince uyarı kalkar;
  // yenilenemezse kullanıcıya ne yapacağı söylenir.
  async function handleAlreadyVerified() {
    try {
      await refreshUser()
    } catch {
      setMessage({
        type: 'error',
        text: 'Hesabın zaten doğrulanmış görünüyor. Sayfayı yenileyip tekrar giriş yapabilirsin.',
      })
    }
  }

  async function handleResend() {
    setSending(true)
    setMessage(null)
    try {
      await resendVerification()
      setMessage({
        type: 'success',
        text: `Yeni doğrulama bağlantısı ${user.email} adresine gönderildi. Önceki bağlantılar artık geçersiz.`,
      })
      setWaitSeconds(DEFAULT_WAIT_SECONDS)
    } catch (error) {
      if (error.status === 409) {
        await handleAlreadyVerified()
      } else if (error.status === 429) {
        const { wait, text } = tooManyRequestsState(error)
        setWaitSeconds(wait)
        setMessage({ type: 'error', text })
      } else {
        setMessage({ type: 'error', text: error.message })
      }
    } finally {
      setSending(false)
    }
  }

  const disabled = sending || waitSeconds > 0

  return (
    <div className="alert alert-warning verification-notice" role="status">
      <p>
        <strong>Hesabın henüz doğrulanmadı.</strong> {user.email} adresine gönderilen bağlantıya
        tıkla. Mentor profili oluşturma ve mentor arama hesabın doğrulandıktan sonra açılır.
      </p>
      <button
        type="button"
        className="btn btn-secondary btn-small"
        onClick={handleResend}
        disabled={disabled}
      >
        {sending
          ? 'Gönderiliyor…'
          : waitSeconds > 0
            ? `Yeniden gönder (${formatWait(waitSeconds)})`
            : 'Doğrulama e-postasını yeniden gönder'}
      </button>
      {message && (
        <p
          className={message.type === 'error' ? 'verification-error' : 'verification-success'}
          role={message.type === 'error' ? 'alert' : undefined}
        >
          {message.text}
        </p>
      )}
    </div>
  )
}
