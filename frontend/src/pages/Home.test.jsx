// Ana sayfa testleri (sorumlu: Berat).
// - Giriş yapmamış: tanıtım, kayıt/giriş linkleri, iki yolun adımları
// - Giriş yapmış: sıradaki randevu, boş durum, hata, yapılacaklar
// - summarize(): randevu listesinden özet

import { render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuth } from '../auth/AuthContext.jsx'
import { collectPages, summarize } from '../components/home/summary.js'
import { useUnreadCount } from '../notifications/UnreadCountContext.jsx'
import { ApiError } from '../services/api.js'
import { listAppointments } from '../services/appointmentApi.js'
import Home from './Home.jsx'

vi.mock('../auth/AuthContext.jsx', () => ({ useAuth: vi.fn() }))
vi.mock('../notifications/UnreadCountContext.jsx', () => ({ useUnreadCount: vi.fn() }))
vi.mock('../components/VerificationNotice.jsx', () => ({ default: () => null }))
vi.mock('../services/appointmentApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  listAppointments: vi.fn(),
}))

const USER = { id: 12, full_name: 'Mehmet Kaya', email: 'mehmet@ornek.edu.tr', is_verified: true }
const HOUR = 60 * 60 * 1000

function appointment({ id, status, role = 'mentee', startsIn = 24 * HOUR }) {
  const start = Date.now() + startsIn
  return {
    id,
    status,
    my_role: role,
    slot: {
      id,
      starts_at: new Date(start).toISOString(),
      ends_at: new Date(start + HOUR).toISOString(),
    },
    course: { id: 5, code: 'MAT101', name: 'Matematik I' },
    mentor: { id: 7, full_name: 'Ayşe Yılmaz', mentor_id: 3 },
    mentee: { id: 12, full_name: 'Mehmet Kaya' },
  }
}

function renderHome({ user = USER, unread = 0 } = {}) {
  useAuth.mockReturnValue({ user, isAuthenticated: Boolean(user) })
  useUnreadCount.mockReturnValue({ unreadCount: unread })
  render(
    <MemoryRouter>
      <Home />
    </MemoryRouter>,
  )
}

const page = (items, { offset = 0, hasMore = false } = {}) => ({
  items,
  limit: 50,
  offset,
  has_more: hasMore,
})

// İki istek: sıradaki randevu (ends_after, limit 1) ve bekleyen talepler (starts_from, sayfalı).
// Yanıtlar isteğin durum filtresine göre verilir.
function serve({ approved = [], pending = [] } = {}) {
  listAppointments.mockImplementation((filters) =>
    Promise.resolve(page(filters.statuses.includes('approved') ? approved : pending)),
  )
}

const callFor = (status) =>
  listAppointments.mock.calls.map(([filters]) => filters).filter((f) => f.statuses[0] === status)

beforeEach(() => vi.clearAllMocks())

describe('Ana sayfa — giriş yapmamış', () => {
  it('tanıtımı, kayıt ve giriş linklerini gösterir', () => {
    renderHome({ user: null })
    expect(
      screen.getByRole('heading', { level: 1, name: 'Bu dersi geçen biri sana anlatsın.' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('img', { name: /Ders al ve Ders ver/ })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Kayıt ol' })).toHaveAttribute('href', '/register')
    expect(screen.getByRole('link', { name: 'Giriş yap' })).toHaveAttribute('href', '/login')
    expect(listAppointments).not.toHaveBeenCalled()
  })

  it('iki yolu üçer adımla anlatır', () => {
    renderHome({ user: null })
    for (const title of ['Ders almak için', 'Ders vermek için']) {
      const path = screen.getByRole('heading', { level: 3, name: title }).closest('article')
      expect(within(path).getAllByRole('listitem')).toHaveLength(3)
    }
  })
})

describe('Ana sayfa — giriş yapmış', () => {
  it("ilk adla selamlar; geçmiş randevuları tarih filtreleriyle backend'de eler", async () => {
    serve()
    const before = Date.now()
    renderHome()
    expect(screen.getByRole('heading', { level: 1, name: 'Merhaba, Mehmet' })).toBeInTheDocument()
    await screen.findByText('Onaylanmış yaklaşan bir randevun yok.')
    expect(listAppointments).toHaveBeenCalledTimes(2)

    const [next] = callFor('approved')
    expect(next).toEqual({
      role: 'all',
      statuses: ['approved'],
      endsAfter: expect.any(String),
      limit: 1,
    })
    const [pending] = callFor('pending')
    expect(pending).toEqual({
      role: 'all',
      statuses: ['pending'],
      startsFrom: next.endsAfter,
      limit: 50,
      offset: 0,
    })
    // Saat dilimli ("Z") ve sayfanın açıldığı an.
    expect(next.endsAfter).toMatch(/Z$/)
    expect(Date.parse(next.endsAfter)).toBeGreaterThanOrEqual(before - 1000)
  })

  it('bekleyen talepler birden çok sayfaysa hepsini sayar', async () => {
    const pending = (from) =>
      Array.from({ length: 50 }, (_, i) =>
        appointment({ id: from + i, status: 'pending', role: 'mentor' }),
      )
    listAppointments.mockImplementation((filters) => {
      if (filters.statuses[0] === 'approved') return Promise.resolve(page([]))
      return Promise.resolve(
        filters.offset === 0
          ? page(pending(1), { hasMore: true })
          : page(pending(51).slice(0, 10), { offset: 50 }),
      )
    })
    renderHome()
    expect(await screen.findByRole('link', { name: '60 talep yanıtını bekliyor' })).toBeVisible()
    expect(callFor('pending').map((f) => f.offset)).toEqual([0, 50])
  })

  it('şu an devam eden randevuyu sıradaki olarak gösterir ve işaretler', async () => {
    serve({ approved: [appointment({ id: 1, status: 'approved', startsIn: -20 * 60 * 1000 })] })
    renderHome()
    const panel = screen.getByRole('region', { name: 'Sıradaki randevun' })
    expect(await within(panel).findByText('Şu an devam ediyor')).toBeInTheDocument()
    expect(within(panel).getByText('MAT101 · Matematik I')).toBeInTheDocument()
  })

  // Mert (#50): randevu uçları doğrulanmış hesap ister; doğrulanmamışta 403 metni görünmesin.
  it('doğrulanmamış hesapta randevu istemez, randevu kartını çizmez', () => {
    renderHome({ user: { ...USER, is_verified: false }, unread: 2 })
    expect(listAppointments).not.toHaveBeenCalled()
    expect(screen.queryByRole('region', { name: 'Sıradaki randevun' })).not.toBeInTheDocument()
    expect(screen.queryByText(/gösterilemiyor/)).not.toBeInTheDocument()
    expect(screen.getByRole('link', { name: '2 okunmamış bildirimin var' })).toBeInTheDocument()
  })

  it('sıradaki onaylı randevuyu ders ve mentör adıyla gösterir', async () => {
    serve({ approved: [appointment({ id: 1, status: 'approved' })] })
    renderHome()
    const panel = screen.getByRole('region', { name: 'Sıradaki randevun' })
    expect(await within(panel).findByText('MAT101 · Matematik I')).toBeInTheDocument()
    expect(within(panel).queryByText('Şu an devam ediyor')).not.toBeInTheDocument()
    expect(within(panel).getByText('Mentörün: Ayşe Yılmaz')).toBeInTheDocument()
    expect(within(panel).getByRole('link', { name: 'Randevularım' })).toHaveAttribute(
      'href',
      '/randevularim',
    )
  })

  it('mentör olunan randevuda öğrenciyi ve mentör takvimini gösterir', async () => {
    serve({ approved: [appointment({ id: 1, status: 'approved', role: 'mentor' })] })
    renderHome()
    expect(await screen.findByText('Öğrencin: Mehmet Kaya')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Mentör takvimi' })).toHaveAttribute(
      'href',
      '/mentor/randevular',
    )
  })

  it('randevu yoksa mentor aramaya yönlendirir', async () => {
    serve()
    renderHome()
    const panel = screen.getByRole('region', { name: 'Sıradaki randevun' })
    await within(panel).findByText('Onaylanmış yaklaşan bir randevun yok.')
    expect(within(panel).getByRole('link', { name: 'Mentor ara' })).toHaveAttribute(
      'href',
      '/mentor/search',
    )
  })

  it('istek başarısız olursa yalnız randevu kartında hata metni çıkar', async () => {
    listAppointments.mockRejectedValue(new ApiError(500, 'Sunucuda bir hata oluştu.'))
    renderHome()
    expect(await screen.findByText(/Randevular şu an gösterilemiyor/)).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Ders al' })).toBeInTheDocument()
  })

  it('yanıt bekleyen talepleri ve okunmamış bildirimleri link olarak gösterir', async () => {
    serve({
      pending: [
        appointment({ id: 1, status: 'pending', role: 'mentor' }),
        appointment({ id: 2, status: 'pending', role: 'mentor' }),
        appointment({ id: 3, status: 'pending', role: 'mentee' }),
      ],
    })
    renderHome({ unread: 4 })
    expect(await screen.findByRole('link', { name: '2 talep yanıtını bekliyor' })).toHaveAttribute(
      'href',
      '/mentor/randevular',
    )
    expect(screen.getByRole('link', { name: '1 talebin mentör onayı bekliyor' })).toHaveAttribute(
      'href',
      '/randevularim',
    )
    expect(screen.getByRole('link', { name: '4 okunmamış bildirimin var' })).toHaveAttribute(
      'href',
      '/notifications',
    )
  })

  it('bekleyen bir şey yoksa yapılacaklar listesi çizilmez', async () => {
    serve()
    renderHome()
    await screen.findByText('Onaylanmış yaklaşan bir randevun yok.')
    expect(screen.queryByRole('region', { name: 'Seni bekleyenler' })).not.toBeInTheDocument()
  })
})

describe('collectPages', () => {
  const pageOf = (ids, hasMore) => ({ items: ids.map((id) => ({ id })), has_more: hasMore })

  it('has_more bitene kadar sayfaları toplar, kayan kayıtları bir kez alır', async () => {
    const fetchPage = vi
      .fn()
      .mockResolvedValueOnce(pageOf([1, 2], true))
      .mockResolvedValueOnce(pageOf([2, 3], false))
    expect((await collectPages(fetchPage, 10)).map((item) => item.id)).toEqual([1, 2, 3])
    expect(fetchPage.mock.calls).toEqual([[0], [1]])
  })

  it('en fazla maxPages sayfa ister', async () => {
    const fetchPage = vi.fn((n) => Promise.resolve(pageOf([n], true)))
    expect(await collectPages(fetchPage, 3)).toHaveLength(3)
    expect(fetchPage).toHaveBeenCalledTimes(3)
  })

  it('boş sayfa gelirse has_more olsa da durur', async () => {
    const fetchPage = vi.fn().mockResolvedValue(pageOf([], true))
    expect(await collectPages(fetchPage, 10)).toEqual([])
    expect(fetchPage).toHaveBeenCalledOnce()
  })
})

describe('summarize', () => {
  it('bitmemiş ilk onaylıyı sıradaki sayar; devam edeni işaretler', () => {
    const approved = [
      appointment({ id: 1, status: 'approved', startsIn: -2 * HOUR }), // bitmiş (güvence)
      appointment({ id: 2, status: 'approved', startsIn: -HOUR / 2 }), // devam ediyor
      appointment({ id: 3, status: 'approved', startsIn: HOUR }),
    ]
    const summary = summarize({ approved, pending: [] })
    expect(summary.next).toMatchObject({ id: 2, ongoing: true })
    expect(summarize({ approved: approved.slice(2), pending: [] }).next).toMatchObject({
      id: 3,
      ongoing: false,
    })
  })

  it('başlamış talepleri saymaz, rolü ayırır', () => {
    const pending = [
      appointment({ id: 1, status: 'pending', role: 'mentor', startsIn: -HOUR }),
      appointment({ id: 2, status: 'pending', role: 'mentor', startsIn: HOUR }),
      appointment({ id: 3, status: 'pending', role: 'mentee', startsIn: HOUR }),
    ]
    expect(summarize({ approved: [], pending })).toMatchObject({
      next: null,
      toAnswer: 1,
      waiting: 1,
    })
  })
})
