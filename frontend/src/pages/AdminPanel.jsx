// /admin: yönetim paneli (Faz 5, UC-7, sorumlu: Miraç). Sözleşme: docs/api-contract.md §24 (Mert).
// - Menüde bağlantı yoktur: is_admin /auth/me yanıtında gelmez, yetkiyi yalnızca sunucu denetler.
//   İlk istek (istatistikler) 403 alırsa erişim engeli gösterilir ve başka istek atılmaz.
// - Üstte genel sayılar, altta şikâyet kuyruğu: mesajlara bakarak gerekçeli karar.

import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { useAuth } from '../auth/AuthContext.jsx'
import ComplaintQueue from '../components/admin/ComplaintQueue.jsx'
import { adminErrorMessage, COMPLAINT_STATUSES, getAdminStats } from '../services/adminApi.js'
import { statusLabel } from '../services/appointmentApi.js'

const APPOINTMENT_ORDER = ['pending', 'approved', 'completed', 'cancelled', 'rejected']

function useAdminStats() {
  const [state, setState] = useState({ status: 'loading', stats: null, error: null })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    const controller = new AbortController()
    getAdminStats({ signal: controller.signal })
      .then((stats) => {
        if (!controller.signal.aborted) setState({ status: 'ready', stats, error: null })
      })
      .catch((error) => {
        if (!controller.signal.aborted) setState({ status: 'error', stats: null, error })
      })
    return () => controller.abort()
  }, [attempt])

  function retry() {
    setState({ status: 'loading', stats: null, error: null })
    setAttempt((value) => value + 1)
  }

  // Karar sonrası sayılar sessizce yenilenir; istek başarısız olursa eski sayılar kalır.
  const refresh = useCallback(() => {
    getAdminStats()
      .then((stats) => setState({ status: 'ready', stats, error: null }))
      .catch(() => {})
  }, [])

  return { ...state, retry, refresh }
}

// Sunucu önce e-posta doğrulamasını denetler: doğrulanmamış hesap, admin olsa da olmasa da 403 alır.
// Bu durumda "yalnızca yöneticilere açık" açıklaması yanıltıcı olur (Mert, #73 incelemesi, not 2).
const DENIED_HELP = {
  unverified:
    'Yönetim paneli için önce e-posta adresinin doğrulanması gerekir. Doğrulama e-postasını ana sayfadaki uyarıdan yeniden isteyebilirsin.',
  notAdmin:
    'Bu sayfa yalnızca yönetici hesaplarına açıktır. Yönetici yetkisi uygulamadan istenemez; sistem sorumlusu tarafından verilir.',
}

function AccessDenied({ error }) {
  const { user } = useAuth()
  const help = user?.is_verified === false ? DENIED_HELP.unverified : DENIED_HELP.notAdmin
  return (
    <>
      <div className="alert alert-warning" role="alert">
        <p style={{ margin: 0 }}>
          <strong>{adminErrorMessage(error)}</strong>
        </p>
        <p style={{ margin: 'var(--space-2) 0 0' }}>{help}</p>
      </div>
      <Link to="/" className="btn btn-secondary">
        Ana sayfaya dön
      </Link>
    </>
  )
}

function StatGroup({ title, rows }) {
  return (
    <div className="card stat-card">
      <h3>{title}</h3>
      <dl className="stat-list">
        {rows.map(([label, value]) => (
          <div key={label}>
            <dt>{label}</dt>
            <dd>{value}</dd>
          </div>
        ))}
      </dl>
    </div>
  )
}

function StatsOverview({ stats }) {
  const groups = [
    [
      'Kullanıcılar',
      [
        ['Toplam', stats.users.total],
        ['E-postası doğrulanmış', stats.users.verified],
        ['Mentör profili olan', stats.users.mentors],
      ],
    ],
    [
      'Randevular',
      APPOINTMENT_ORDER.map((key) => [statusLabel(key), stats.appointments[key] ?? 0]),
    ],
    [
      'Şikâyetler',
      COMPLAINT_STATUSES.map(({ value, label }) => [label, stats.complaints[value] ?? 0]),
    ],
  ]
  return (
    <section className="admin-section" aria-labelledby="admin-stats-heading">
      <h2 id="admin-stats-heading">Genel durum</h2>
      <div className="stat-grid">
        {groups.map(([title, rows]) => (
          <StatGroup key={title} title={title} rows={rows} />
        ))}
      </div>
    </section>
  )
}

function PanelBody({ status, stats, error, retry, refresh }) {
  if (status === 'loading') return <p className="text-muted">Yönetim paneli yükleniyor…</p>
  if (status === 'error' && error?.status === 403) return <AccessDenied error={error} />
  if (status === 'error') {
    return (
      <div className="alert alert-error" role="alert">
        <p style={{ margin: 0 }}>Yönetim paneli yüklenemedi: {adminErrorMessage(error)}</p>
        <button
          type="button"
          className="btn btn-secondary btn-small"
          style={{ marginTop: 'var(--space-2)' }}
          onClick={retry}
        >
          Tekrar dene
        </button>
      </div>
    )
  }
  return (
    <>
      <p className="text-muted page-lead">
        Şikâyetleri incele, randevunun mesajlarına bakarak gerekçeli karar ver.
      </p>
      <StatsOverview stats={stats} />
      <ComplaintQueue counts={stats.complaints} onChanged={refresh} />
    </>
  )
}

export default function AdminPanel() {
  const panel = useAdminStats()
  return (
    <main className="container admin-page">
      <h1>Yönetim paneli</h1>
      <PanelBody {...panel} />
    </main>
  )
}
