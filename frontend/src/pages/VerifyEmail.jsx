// E-posta doğrulama sayfası (sorumlu: Berat). Rota: /verify-email?token=...
// Kayıttan sonra gelen e-postadaki bağlantı buraya açılır; token POST /auth/verify-email'e gönderilir.
//
// Güvenlik: Token, sayfa açılır açılmaz adres çubuğundan silinir. Böylece tarayıcı geçmişinde
// ve başka sitelere giden Referer başlığında kalmaz (Mert'in PR #17 notu).
// Token tek kullanımlıktır: React geliştirme modunda (StrictMode) effect iki kez çalışabilir.
// İkinci istek "geçersiz token" alacağı için aynı token'ın isteği tek bir Promise'te paylaşılır.

import { useEffect, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext.jsx'
import AuthLayout from '../components/auth/AuthLayout.jsx'
import { ApiError } from '../services/api.js'
import { verifyEmail } from '../services/authApi.js'

const inFlight = new Map() // token → Promise

function verifyOnce(token) {
  if (!inFlight.has(token)) {
    // Yalnızca bekleyen istek paylaşılır; sonuçlanınca kayıt silinir.
    // Böylece ağ hatasından sonra "Tekrar dene" hemen yeni istek gönderir.
    const request = verifyEmail(token).finally(() => inFlight.delete(token))
    inFlight.set(token, request)
  }
  return inFlight.get(token)
}

function readTokenFromUrl() {
  return new URLSearchParams(window.location.search).get('token')?.trim() || null
}

// Doğrulama isteğinin durumu: 'loading' | 'success' | 'invalid' | 'error' | 'missing'
function useEmailVerification(token) {
  const [status, setStatus] = useState(token ? 'loading' : 'missing')
  const [errorMessage, setErrorMessage] = useState('')
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    if (!token) return
    let active = true
    verifyOnce(token)
      .then(() => active && setStatus('success'))
      .catch((error) => {
        if (!active) return
        const invalid = error instanceof ApiError && (error.status === 400 || error.status === 422)
        setStatus(invalid ? 'invalid' : 'error')
        setErrorMessage(invalid ? '' : error.message)
      })
    return () => {
      active = false
    }
  }, [token, attempt])

  const retry = () => {
    setStatus('loading')
    setAttempt((value) => value + 1)
  }

  return { status, errorMessage, retry }
}

// Sol paneldeki maddeler (görünüm: Berat): doğrulamadan sonra neler açılır.
const VERIFY_POINTS = [
  'Doğrulanan hesapla mentor arayabilir ve randevu talep edebilirsin.',
  'Ders vermek istersen mentor profilini aynı hesaptan açarsın.',
  'Bağlantı tek kullanımlık; süresi dolarsa yenisini isteyebilirsin.',
]

// Giriş yapmışsa ana sayfaya, yapmamışsa giriş sayfasına yönlendiren buton.
function NextStepLink({ isAuthenticated }) {
  return (
    <Link to={isAuthenticated ? '/' : '/login'} className="btn btn-primary">
      {isAuthenticated ? 'Ana sayfaya git' : 'Giriş yap'}
    </Link>
  )
}

function LoadingResult() {
  return (
    <p role="status" aria-live="polite">
      Hesabın doğrulanıyor…
    </p>
  )
}

function SuccessResult({ isAuthenticated }) {
  return (
    <>
      <div className="alert alert-success" role="status">
        <strong>Hesabın doğrulandı.</strong> Artık mentor profili oluşturabilir ve mentor
        arayabilirsin.
      </div>
      <NextStepLink isAuthenticated={isAuthenticated} />
    </>
  )
}

function InvalidResult({ isAuthenticated, isUnverified }) {
  return (
    <>
      <div className="alert alert-error" role="alert">
        <strong>Doğrulama bağlantısı geçersiz veya süresi dolmuş.</strong> Bağlantı daha önce
        kullanılmış olabilir ya da yerine yenisi gönderilmiş olabilir.
      </div>
      <p className="text-muted">
        {isUnverified
          ? 'Ana sayfadaki uyarıdan yeni bir doğrulama e-postası isteyebilirsin.'
          : 'Hesabın zaten doğrulandıysa giriş yapabilirsin. Değilse giriş yaptıktan sonra yeni bir doğrulama e-postası isteyebilirsin.'}
      </p>
      <NextStepLink isAuthenticated={isAuthenticated} />
    </>
  )
}

function ErrorResult({ message, onRetry }) {
  return (
    <>
      <div className="alert alert-error" role="alert">
        {message}
      </div>
      <button type="button" className="btn btn-primary" onClick={onRetry}>
        Tekrar dene
      </button>
    </>
  )
}

function MissingResult() {
  return (
    <>
      <div className="alert alert-error" role="alert">
        Doğrulama bağlantısı eksik. E-postandaki bağlantıyı açtığından emin ol.
      </div>
      <Link to="/" className="btn btn-secondary">
        Ana sayfaya dön
      </Link>
    </>
  )
}

export default function VerifyEmail() {
  const navigate = useNavigate()
  const { user, isAuthenticated, refreshUser } = useAuth()
  // Token yalnızca ilk render'da okunur ve bellekte tutulur.
  const [token] = useState(readTokenFromUrl)
  const { status, errorMessage, retry } = useEmailVerification(token)

  // Token'ı adres çubuğundan sil.
  useEffect(() => {
    if (window.location.search) navigate('/verify-email', { replace: true })
  }, [navigate])

  // Doğrulama başarılıysa ve kullanıcı giriş yapmışsa bilgisini yenile; "doğrulanmadı" uyarısı kalksın.
  useEffect(() => {
    if (status === 'success' && isAuthenticated) refreshUser().catch(() => {})
  }, [status, isAuthenticated, refreshUser])

  const results = {
    loading: <LoadingResult />,
    success: <SuccessResult isAuthenticated={isAuthenticated} />,
    invalid: (
      <InvalidResult
        isAuthenticated={isAuthenticated}
        isUnverified={isAuthenticated && user?.is_verified === false}
      />
    ),
    error: <ErrorResult message={errorMessage} onRetry={retry} />,
    missing: <MissingResult />,
  }

  return (
    <AuthLayout title="Neredeyse tamam." points={VERIFY_POINTS}>
      <section className="card auth-card" aria-labelledby="verify-title">
        <h1 id="verify-title">E-posta doğrulama</h1>
        {results[status]}
      </section>
    </AuthLayout>
  )
}
