// Notifications ekranı testleri (sorumlu: Miraç). Sözleşme: docs/api-contract.md §16.
// Kara kutu: yükleme, boş liste, okundu işaretleme (tek / hepsi), sayfalama ve menü sayacıyla eşitleme.
// API katmanı (notificationApi.js) ve oturum (useAuth) sahte fonksiyonlarla değiştirilir.

import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuth } from '../auth/AuthContext.jsx'
import Navbar from '../components/Navbar.jsx'
import { UnreadCountProvider } from '../notifications/UnreadCountContext.jsx'
import { ApiError } from '../services/api.js'
import {
  getUnreadCount,
  listNotifications,
  markAllRead,
  markRead,
} from '../services/notificationApi.js'
import Notifications from './Notifications.jsx'

vi.mock('../auth/AuthContext.jsx', () => ({ useAuth: vi.fn() }))

vi.mock('../services/notificationApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  listNotifications: vi.fn(),
  getUnreadCount: vi.fn(),
  markRead: vi.fn(),
  markAllRead: vi.fn(),
}))

const NOW = Date.now()
const minutesAgo = (minutes) => new Date(NOW - minutes * 60 * 1000).toISOString()

function notification(id, overrides = {}) {
  return {
    id,
    type: 'appointment_approved',
    message: `Bildirim ${id}`,
    actor: { id: 7, full_name: 'Ayşe Yılmaz' },
    appointment_id: 15,
    is_read: false,
    created_at: minutesAgo(100 - id),
    ...overrides,
  }
}

const page = (items, { offset = 0, hasMore = false } = {}) => ({
  items,
  limit: 20,
  offset,
  has_more: hasMore,
})

const FIRST = [
  notification(3, {
    type: 'appointment_requested',
    message: 'Zeynep Arslan size randevu talebi gönderdi.',
    created_at: minutesAgo(5),
  }),
  notification(2, {
    type: 'new_message',
    message: 'Can Demir size yeni bir mesaj gönderdi.',
    created_at: minutesAgo(90),
  }),
  notification(1, {
    message: 'Ayşe Yılmaz randevu talebinizi onayladı.',
    is_read: true,
    created_at: minutesAgo(60 * 24 * 2),
  }),
]

function renderPage() {
  return render(
    <MemoryRouter>
      <UnreadCountProvider>
        <Navbar />
        <Notifications />
      </UnreadCountProvider>
    </MemoryRouter>,
  )
}

async function openList(items = FIRST, options) {
  listNotifications.mockResolvedValueOnce(page(structuredClone(items), options))
  const view = renderPage()
  await screen.findByRole('list', { name: 'Bildirimler' })
  await act(async () => {})
  return view
}

const list = () => screen.getByRole('list', { name: 'Bildirimler' })
const rows = () => within(list()).getAllByRole('listitem')
const markAllButton = () =>
  screen.getByRole('button', { name: /Tümünü okundu işaretle|İşaretleniyor…/ })
const navLink = () => screen.getByRole('link', { name: /^Bildirimler/ })

beforeEach(() => {
  vi.resetAllMocks()
  useAuth.mockReturnValue({
    user: { id: 1, full_name: 'Miraç', email: 'm@example.edu.tr', is_verified: true },
    isAuthenticated: true,
    logout: vi.fn(),
  })
  getUnreadCount.mockResolvedValue({ unread_count: 2 })
})

describe('Notifications: yükleme', () => {
  it('yüklenirken bilgi mesajı gösterir; ilk sayfa limit 20, offset 0 ile istenir', () => {
    listNotifications.mockReturnValue(new Promise(() => {}))
    renderPage()
    expect(screen.getByRole('heading', { level: 1, name: 'Bildirimler' })).toBeInTheDocument()
    expect(screen.getByText('Bildirimler yükleniyor…')).toBeInTheDocument()
    expect(listNotifications).toHaveBeenCalledWith(
      { limit: 20, offset: 0 },
      { signal: expect.any(AbortSignal) },
    )
  })

  it('sayfadan çıkılınca ilk sayfa isteği iptal edilir', () => {
    listNotifications.mockReturnValue(new Promise(() => {}))
    const { unmount } = renderPage()
    const { signal } = listNotifications.mock.calls[0][1]
    unmount()
    expect(signal.aborted).toBe(true)
  })

  it.each([
    ['yanıt', (settle) => settle.resolve(page(FIRST))],
    ['AbortError', (settle) => settle.reject(new DOMException('iptal', 'AbortError'))],
  ])('sayfa kapandıktan sonra gelen %s yok sayılır', async (_, finish) => {
    const settle = {}
    listNotifications.mockReturnValueOnce(
      new Promise((resolve, reject) => Object.assign(settle, { resolve, reject })),
    )
    const { unmount } = renderPage()
    unmount()
    await act(async () => finish(settle))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })

  it('yüklenemezse hata ve "Tekrar dene"; tekrar denemede liste gelir', async () => {
    listNotifications.mockRejectedValueOnce(new ApiError(500, null, { hadToken: true }))
    renderPage()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(
      'Bildirimler yüklenemedi: Sunucuda bir hata oluştu. Lütfen daha sonra tekrar dene.',
    )
    listNotifications.mockResolvedValueOnce(page(structuredClone(FIRST)))
    await userEvent.click(within(alert).getByRole('button', { name: 'Tekrar dene' }))
    expect(await screen.findByRole('list', { name: 'Bildirimler' })).toBeInTheDocument()
    expect(listNotifications).toHaveBeenCalledTimes(2)
  })

  it('doğrulanmamış hesap (403) için sözleşmedeki mesaj gösterilir', async () => {
    listNotifications.mockRejectedValueOnce(new ApiError(403, null, { hadToken: true }))
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent('Hesabın henüz doğrulanmadı.')
  })

  it('bildirim yoksa boş durum metni; "Tümünü okundu" düğmesi yok', async () => {
    listNotifications.mockResolvedValueOnce(page([]))
    renderPage()
    expect(await screen.findByText(/Henüz bildirimin yok\./)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Tümünü okundu işaretle' })).not.toBeInTheDocument()
  })

  it('sayfa açılınca menüdeki sayaç sunucuyla eşitlenir', async () => {
    await openList()
    // Biri sağlayıcının ilk okuması, biri sayfanın açılış eşitlemesi.
    expect(getUnreadCount).toHaveBeenCalledTimes(2)
    expect(navLink()).toHaveAccessibleName('Bildirimler 2 okunmamış')
  })
})

describe('Notifications: liste', () => {
  it('en yeniden eskiye; tür etiketi, göreli zaman ve okunmamış işareti', async () => {
    await openList()
    const [first, second, third] = rows()
    expect(first).toHaveTextContent('Randevu talebi')
    expect(first).toHaveTextContent('5 dk önce')
    expect(first).toHaveTextContent('Okunmadı: Zeynep Arslan size randevu talebi gönderdi.')
    expect(first).toHaveClass('notification-unread')
    expect(second).toHaveTextContent('Yeni mesaj')
    expect(second).toHaveTextContent('1 sa önce')
    expect(third).toHaveTextContent('2 gün önce')
    expect(third).not.toHaveTextContent('Okunmadı')
    expect(third).not.toHaveClass('notification-unread')
    expect(within(first).getByText('5 dk önce')).toHaveAttribute('datetime', FIRST[0].created_at)
  })

  it('yalnız okunmamış bildirimde "Okundu işaretle" düğmesi var; adı bildirimi söyler', async () => {
    await openList()
    const buttons = within(list()).getAllByRole('button')
    expect(buttons.map((button) => button.getAttribute('aria-label'))).toEqual([
      'Okundu işaretle: Zeynep Arslan size randevu talebi gönderdi.',
      'Okundu işaretle: Can Demir size yeni bir mesaj gönderdi.',
    ])
  })
})

describe('Notifications: randevu talebine bağlantı', () => {
  it('yalnız randevu talebi bildiriminde "Talebi yanıtla" mentör takvimine gider', async () => {
    await openList()
    const links = within(list()).getAllByRole('link', { name: 'Talebi yanıtla' })
    expect(links).toHaveLength(1)
    expect(links[0]).toHaveAttribute('href', '/mentor/randevular')
    expect(rows()[0]).toContainElement(links[0])
  })

  it('"Yeni mesaj" bildiriminde "Mesajı gör" randevunun mesajlarına gider (Faz 5)', async () => {
    await openList()
    const links = within(list()).getAllByRole('link', { name: 'Mesajı gör' })
    expect(links).toHaveLength(1)
    expect(rows()[1]).toContainElement(links[0])
    expect(links[0].getAttribute('href')).toMatch(/^\/randevular\/\d+\/mesajlar$/)
  })
})

describe('Notifications: tek bildirimi okundu işaretleme', () => {
  const markButton = (message) =>
    screen.getByRole('button', { name: `Okundu işaretle: ${message}` })

  it('istek atılır; vurgu kalkar, sayaç düşer, odak bildirime geçer', async () => {
    await openList()
    markRead.mockResolvedValueOnce({ ...FIRST[0], is_read: true })
    await userEvent.click(markButton(FIRST[0].message))
    expect(markRead).toHaveBeenCalledWith(3)
    const [first] = rows()
    expect(first).not.toHaveClass('notification-unread')
    expect(within(first).queryByRole('button')).not.toBeInTheDocument()
    expect(first).toHaveFocus()
    expect(navLink()).toHaveAccessibleName('Bildirimler 1 okunmamış')
  })

  it('istek sürerken düğme kilitli ve "İşaretleniyor…"', async () => {
    await openList()
    markRead.mockReturnValueOnce(new Promise(() => {}))
    await userEvent.click(markButton(FIRST[0].message))
    expect(markButton(FIRST[0].message)).toBeDisabled()
    expect(markButton(FIRST[0].message)).toHaveTextContent('İşaretleniyor…')
    // Diğer bildirimin düğmesi etkilenmez.
    expect(markButton(FIRST[1].message)).toBeEnabled()
  })

  it('404 (bildirim artık yok) → listeden kalkar, bilgi mesajı, sayaç yeniden okunur', async () => {
    await openList()
    markRead.mockRejectedValueOnce(new ApiError(404, 'Bildirim bulunamadı', { hadToken: true }))
    getUnreadCount.mockResolvedValue({ unread_count: 1 })
    await userEvent.click(markButton(FIRST[0].message))
    expect(screen.getByRole('status')).toHaveTextContent(
      'Bu bildirim artık bulunamadı; listeden kaldırıldı.',
    )
    expect(rows()).toHaveLength(2)
    expect(getUnreadCount).toHaveBeenCalledTimes(3)
    expect(navLink()).toHaveAccessibleName('Bildirimler 1 okunmamış')
  })

  it('başka hata → hata mesajı; bildirim okunmamış kalır, düğme yeniden kullanılabilir', async () => {
    await openList()
    markRead.mockRejectedValueOnce(new ApiError(0, null))
    await userEvent.click(markButton(FIRST[0].message))
    expect(screen.getByRole('alert')).toHaveTextContent('Sunucuya ulaşılamadı.')
    expect(rows()[0]).toHaveClass('notification-unread')
    expect(markButton(FIRST[0].message)).toBeEnabled()
    expect(navLink()).toHaveAccessibleName('Bildirimler 2 okunmamış')
  })
})

describe('Notifications: tümünü okundu işaretleme', () => {
  it('istek atılır; tüm vurgular kalkar, sayaç kaybolur, sonuç mesajı', async () => {
    await openList()
    markAllRead.mockResolvedValueOnce({ updated: 2 })
    await userEvent.click(markAllButton())
    expect(markAllRead).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('status')).toHaveTextContent('2 bildirim okundu olarak işaretlendi.')
    expect(within(list()).queryAllByRole('button')).toHaveLength(0)
    expect(navLink()).toHaveAccessibleName('Bildirimler')
    expect(markAllButton()).toBeDisabled()
  })

  it('sunucu 0 güncellediyse buna göre mesaj', async () => {
    await openList()
    markAllRead.mockResolvedValueOnce({ updated: 0 })
    await userEvent.click(markAllButton())
    expect(screen.getByRole('status')).toHaveTextContent('Okunmamış bildirimin yoktu.')
  })

  it('istek sürerken düğme kilitli', async () => {
    await openList()
    markAllRead.mockReturnValueOnce(new Promise(() => {}))
    await userEvent.click(markAllButton())
    expect(markAllButton()).toBeDisabled()
    expect(markAllButton()).toHaveTextContent('İşaretleniyor…')
  })

  it('hata → hata mesajı; vurgular kalır', async () => {
    await openList()
    markAllRead.mockRejectedValueOnce(new ApiError(500, null, { hadToken: true }))
    await userEvent.click(markAllButton())
    expect(screen.getByRole('alert')).toHaveTextContent('Sunucuda bir hata oluştu.')
    expect(rows()[0]).toHaveClass('notification-unread')
    expect(markAllButton()).toBeEnabled()
  })

  it('hiç okunmamış yoksa (liste ve sayaç) düğme kapalı', async () => {
    getUnreadCount.mockResolvedValue({ unread_count: 0 })
    await openList([FIRST[2]])
    expect(markAllButton()).toBeDisabled()
  })

  it('yüklü listede okunmamış yok ama sayaç > 0 (eski sayfalarda) → düğme açık', async () => {
    await openList([FIRST[2]])
    expect(markAllButton()).toBeEnabled()
  })
})

describe('Notifications: sayfalama', () => {
  const moreButton = () => screen.getByRole('button', { name: /Daha fazla göster|Yükleniyor…/ })

  it('has_more yoksa "Daha fazla göster" yok', async () => {
    await openList()
    expect(screen.queryByRole('button', { name: 'Daha fazla göster' })).not.toBeInTheDocument()
  })

  it('sonraki sayfa offset ile istenir, listeye eklenir; odak ilk yeni bildirimde', async () => {
    await openList(FIRST, { hasMore: true })
    listNotifications.mockResolvedValueOnce(
      page([notification(30, { is_read: true }), notification(29)], { offset: 3, hasMore: true }),
    )
    await userEvent.click(moreButton())
    expect(listNotifications).toHaveBeenLastCalledWith({ limit: 20, offset: 3 })
    expect(rows()).toHaveLength(5)
    expect(rows()[3]).toHaveFocus()
    expect(moreButton()).toBeEnabled()

    listNotifications.mockResolvedValueOnce(page([notification(28)], { offset: 5 }))
    await userEvent.click(moreButton())
    expect(listNotifications).toHaveBeenLastCalledWith({ limit: 20, offset: 5 })
    expect(screen.queryByRole('button', { name: 'Daha fazla göster' })).not.toBeInTheDocument()
  })

  it('sonraki sayfa boş gelirse liste değişmez, düğme kalkar', async () => {
    await openList(FIRST, { hasMore: true })
    listNotifications.mockResolvedValueOnce(page([], { offset: 3 }))
    await userEvent.click(moreButton())
    expect(rows()).toHaveLength(3)
    expect(screen.queryByRole('button', { name: 'Daha fazla göster' })).not.toBeInTheDocument()
  })

  it('liste açıkken yeni bildirim geldiyse tekrar gelen kayıt iki kez gösterilmez', async () => {
    await openList(FIRST, { hasMore: true })
    // Yeni bir bildirim eklendiği için id 1 ikinci sayfada tekrar geldi (sözleşme §16).
    listNotifications.mockResolvedValueOnce(page([FIRST[2], notification(0)], { offset: 3 }))
    await userEvent.click(moreButton())
    expect(rows()).toHaveLength(4)
    expect(screen.getAllByText(FIRST[2].message)).toHaveLength(1)
  })

  it('istek sürerken düğme kilitli ve "Yükleniyor…"', async () => {
    await openList(FIRST, { hasMore: true })
    listNotifications.mockReturnValueOnce(new Promise(() => {}))
    await userEvent.click(moreButton())
    expect(moreButton()).toBeDisabled()
    expect(moreButton()).toHaveTextContent('Yükleniyor…')
  })

  it('hata → mesaj; liste korunur, düğme yeniden denenebilir', async () => {
    await openList(FIRST, { hasMore: true })
    listNotifications.mockRejectedValueOnce(new ApiError(0, null))
    await userEvent.click(moreButton())
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Daha fazla bildirim yüklenemedi: Sunucuya ulaşılamadı.',
    )
    expect(rows()).toHaveLength(3)
    expect(moreButton()).toBeEnabled()
  })
})
