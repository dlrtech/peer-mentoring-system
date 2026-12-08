// "Hesabın doğrulanmadı" uyarısı + doğrulama e-postasını yeniden gönderme (sorumlu: Berat).
// POST /auth/resend-verification:
//   200 → gönderildi; 409 → zaten doğrulanmış; 429 → beklemek gerekiyor (Retry-After, saniye).
// Backend iki gönderim arasında en az 60 sn bekletir; buton bu süre boyunca kapalı kalır.

import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext.jsx'
import { formatWait } from '../services/api.js'
import { resendVerification } from '../services/authApi.js'

const DEFAULT_WAIT_SECONDS = 60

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

  // Doğrulama durumu bilinmiyorsa (null) veya doğrulanmışsa uyarı gösterilmez.
  if (user?.is_verified !== false) return null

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
        // Hesap bu arada doğrulanmış (ör. başka sekmede); bilgiyi yenileyince uyarı kalkar.
        await refreshUser().catch(() => {})
        return
      }
      if (error.status === 429) {
        setWaitSeconds(error.retryAfter ?? DEFAULT_WAIT_SECONDS)
        setMessage({
          type: 'error',
          text: error.retryAfter
            ? error.message
            : 'Kısa süre önce bir doğrulama e-postası gönderildi. Lütfen biraz bekleyip tekrar dene.',
        })
        return
      }
      setMessage({ type: 'error', text: error.message })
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
