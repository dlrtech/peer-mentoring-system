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
  it('ilk adla selamlar; tek sayfa yetiyorsa randevuları tek istekte ister', async () => {
    listAppointments.mockResolvedValue(page([]))
    renderHome()
    expect(screen.getByRole('heading', { level: 1, name: 'Merhaba, Mehmet' })).toBeInTheDocument()
    await screen.findByText('Onaylanmış yaklaşan bir randevun yok.')
    expect(listAppointments).toHaveBeenCalledOnce()
    expect(listAppointments.mock.calls[0][0]).toEqual({
      role: 'all',
      statuses: ['pending', 'approved'],
      limit: 50,
      offset: 0,
    })
  })

  // Mert (#50): geçmişte kalmış açık randevular 50'yi bulursa yaklaşan randevu 2. sayfada kalır.
  it('ilk sayfa geçmiş randevularla dolsa da sonraki sayfadaki yaklaşanı bulur', async () => {
    const past = Array.from({ length: 50 }, (_, i) =>
      appointment({ id: i + 1, status: 'approved', startsIn: -(100 - i) * HOUR }),
    )
    listAppointments
      .mockResolvedValueOnce(page(past, { hasMore: true }))
      .mockResolvedValueOnce(page([appointment({ id: 99, status: 'approved' })], { offset: 50 }))
    renderHome()
    expect(await screen.findByText('MAT101 · Matematik I')).toBeInTheDocument()
    expect(listAppointments).toHaveBeenCalledTimes(2)
    expect(listAppointments.mock.calls[1][0]).toMatchObject({ limit: 50, offset: 50 })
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
    listAppointments.mockResolvedValue(page([appointment({ id: 1, status: 'approved' })]))
    renderHome()
    const panel = screen.getByRole('region', { name: 'Sıradaki randevun' })
    expect(await within(panel).findByText('MAT101 · Matematik I')).toBeInTheDocument()
    expect(within(panel).getByText('Mentörün: Ayşe Yılmaz')).toBeInTheDocument()
    expect(within(panel).getByRole('link', { name: 'Randevularım' })).toHaveAttribute(
      'href',
      '/randevularim',
    )
  })

  it('mentör olunan randevuda öğrenciyi ve mentör takvimini gösterir', async () => {
    listAppointments.mockResolvedValue(
      page([appointment({ id: 1, status: 'approved', role: 'mentor' })]),
    )
    renderHome()
    expect(await screen.findByText('Öğrencin: Mehmet Kaya')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Mentör takvimi' })).toHaveAttribute(
      'href',
      '/mentor/randevular',
    )
  })

  it('randevu yoksa mentor aramaya yönlendirir', async () => {
    listAppointments.mockResolvedValue(page([]))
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
    listAppointments.mockResolvedValue(
      page([
        appointment({ id: 1, status: 'pending', role: 'mentor' }),
        appointment({ id: 2, status: 'pending', role: 'mentor' }),
        appointment({ id: 3, status: 'pending', role: 'mentee' }),
      ]),
    )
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
    listAppointments.mockResolvedValue(page([]))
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
  it('başlamış randevuları atlar, ilk onaylıyı sıradaki sayar', () => {
    const items = [
      appointment({ id: 1, status: 'approved', startsIn: -HOUR }),
      appointment({ id: 2, status: 'pending', role: 'mentor', startsIn: -HOUR }),
      appointment({ id: 3, status: 'pending', role: 'mentor', startsIn: HOUR }),
      appointment({ id: 4, status: 'approved', startsIn: 2 * HOUR }),
      appointment({ id: 5, status: 'approved', startsIn: 3 * HOUR }),
    ]
    const summary = summarize(items)
    expect(summary.next.id).toBe(4)
    expect(summary.toAnswer).toBe(1)
    expect(summary.waiting).toBe(0)
  })
})
