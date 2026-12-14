// Hesabım ekranı (Faz 5, sorumlu: Dilara). Rota: /hesabim
// Ad soyad güncelleme, parola değiştirme ve hesabı kapatma.

import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext.jsx'
import * as accountApi from '../services/accountApi.js'

const WRONG_PASSWORD = 'Mevcut parola hatalı.'

function Message({ result }) {
  if (!result) return null
  return (
    <div
      className={`alert ${result.ok ? 'alert-success' : 'alert-error'}`}
      role={result.ok ? 'status' : 'alert'}
    >
      {result.text}
    </div>
  )
}

function Field({ id, label, ...props }) {
  return (
    <div className="field">
      <label htmlFor={id}>{label}</label>
      <input id={id} {...props} />
    </div>
  )
}

function NameForm() {
  const { user, refreshUser } = useAuth()
  const [name, setName] = useState(user.full_name ?? '')
  const [result, setResult] = useState(null)
  const [saving, setSaving] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    if (name.trim().length < 2) {
      setResult({ ok: false, text: 'Ad soyad en az 2 karakter olmalı.' })
      return
    }
    setSaving(true)
    setResult(null)
    try {
      await accountApi.updateProfile(name.trim())
      await refreshUser()
      setResult({ ok: true, text: 'Ad soyad güncellendi.' })
    } catch (error) {
      setResult({ ok: false, text: error.message })
    } finally {
      setSaving(false)
    }
  }

  return (
    <section className="card account-section" aria-labelledby="account-info-title">
      <h2 id="account-info-title">Bilgilerim</h2>
      <p className="text-muted">E-posta: {user.email}</p>
      <Message result={result} />
      <form onSubmit={handleSubmit} noValidate>
        <Field
          id="full-name"
          label="Ad soyad"
          autoComplete="name"
          maxLength={100}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Kaydediliyor…' : 'Kaydet'}
        </button>
      </form>
    </section>
  )
}

const EMPTY_PASSWORDS = { current: '', next: '', repeat: '' }

function passwordProblem({ current, next, repeat }) {
  if (!current) return 'Mevcut parolanı yaz.'
  if (next.length < 8) return 'Yeni parola en az 8 karakter olmalı.'
  if (next !== repeat) return 'Yeni parolalar birbiriyle aynı değil.'
  if (next === current) return 'Yeni parola mevcut paroladan farklı olmalı.'
  return null
}

function PasswordForm() {
  const { logout } = useAuth()
  const navigate = useNavigate()
  const [form, setForm] = useState(EMPTY_PASSWORDS)
  const [result, setResult] = useState(null)
  const [saving, setSaving] = useState(false)

  const update = (field) => (event) => setForm((prev) => ({ ...prev, [field]: event.target.value }))

  async function handleSubmit(event) {
    event.preventDefault()
    const problem = passwordProblem(form)
    if (problem) {
      setResult({ ok: false, text: problem })
      return
    }
    setSaving(true)
    setResult(null)
    try {
      await accountApi.changePassword({ currentPassword: form.current, newPassword: form.next })
      // Backend parola değişiminden önce verilmiş tüm token'ları (bu oturum dahil) geçersiz kılar.
      // Önce yönlendir: logout() önce çalışsa korumalı rota /login'e kendi state'iyle ({ from })
      // gönderir, passwordChanged bilgisi kaybolur ve girişten sonra /hesabim'a dönülür.
      navigate('/login', { replace: true, state: { passwordChanged: true } })
      logout()
    } catch (error) {
      setResult({ ok: false, text: error.status === 400 ? WRONG_PASSWORD : error.message })
      setSaving(false)
    }
  }

  return (
    <section className="card account-section" aria-labelledby="account-password-title">
      <h2 id="account-password-title">Parola değiştir</h2>
      <Message result={result} />
      <form onSubmit={handleSubmit} noValidate>
        <Field
          id="current-password"
          label="Mevcut parola"
          type="password"
          autoComplete="current-password"
          maxLength={128}
          value={form.current}
          onChange={update('current')}
        />
        <Field
          id="new-password"
          label="Yeni parola"
          type="password"
          autoComplete="new-password"
          maxLength={128}
          value={form.next}
          onChange={update('next')}
        />
        <Field
          id="repeat-password"
          label="Yeni parola (tekrar)"
          type="password"
          autoComplete="new-password"
          maxLength={128}
          value={form.repeat}
          onChange={update('repeat')}
        />
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Değiştiriliyor…' : 'Parolayı değiştir'}
        </button>
      </form>
    </section>
  )
}

function DeleteAccountForm() {
  const { logout } = useAuth()
  const navigate = useNavigate()
  const [confirming, setConfirming] = useState(false)
  const [password, setPassword] = useState('')
  const [result, setResult] = useState(null)
  const [deleting, setDeleting] = useState(false)

  async function handleSubmit(event) {
    event.preventDefault()
    if (!password) {
      setResult({ ok: false, text: 'Onaylamak için parolanı yaz.' })
      return
    }
    setDeleting(true)
    setResult(null)
    try {
      await accountApi.deleteAccount(password)
      navigate('/', { replace: true })
      logout()
    } catch (error) {
      setResult({ ok: false, text: error.status === 400 ? WRONG_PASSWORD : error.message })
      setDeleting(false)
    }
  }

  function handleCancel() {
    setConfirming(false)
    setPassword('')
    setResult(null)
  }

  return (
    <section className="card account-section account-danger" aria-labelledby="account-close-title">
      <h2 id="account-close-title">Hesabı kapat</h2>
      <p>
        Adın ve e-postan silinir, mentör profilin kaldırılır, bekleyen ve yaklaşan randevuların
        iptal edilir. Bu işlem geri alınamaz.
      </p>
      {confirming ? (
        <form onSubmit={handleSubmit} noValidate>
          <Message result={result} />
          <Field
            id="delete-password"
            label="Onaylamak için parolan"
            type="password"
            autoComplete="current-password"
            maxLength={128}
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          <button type="submit" className="btn btn-danger" disabled={deleting}>
            {deleting ? 'Kapatılıyor…' : 'Hesabımı kalıcı olarak kapat'}
          </button>{' '}
          <button
            type="button"
            className="btn btn-secondary"
            onClick={handleCancel}
            disabled={deleting}
          >
            Vazgeç
          </button>
        </form>
      ) : (
        <button type="button" className="btn btn-secondary" onClick={() => setConfirming(true)}>
          Hesabımı kapatmak istiyorum
        </button>
      )}
    </section>
  )
}

export default function Account() {
  return (
    <main className="container account-page">
      <h1>Hesabım</h1>
      <NameForm />
      <PasswordForm />
      <DeleteAccountForm />
    </main>
  )
}
