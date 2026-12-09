// UnreadCountContext + menü sayacı testleri (sorumlu: Miraç).
// - Yalnız doğrulanmış kullanıcı için istek; sayaç biçimi (0 gizli, 99+).
// - Dakikada bir yenileme, gizli sekmede bekleme, sekmeye dönünce yenileme.
// - Hata son değeri korur; çıkışta istek iptal edilir.

import { act, render, renderHook, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuth } from '../auth/AuthContext.jsx'
import Navbar from '../components/Navbar.jsx'
import { ApiError } from '../services/api.js'
import { getUnreadCount } from '../services/notificationApi.js'
import { UnreadCountProvider, useUnreadCount } from './UnreadCountContext.jsx'

vi.mock('../auth/AuthContext.jsx', () => ({ useAuth: vi.fn() }))

vi.mock('../services/notificationApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  getUnreadCount: vi.fn(),
}))

const VERIFIED = { id: 1, full_name: 'Miraç', email: 'm@example.edu.tr', is_verified: true }

function signIn(user) {
  useAuth.mockReturnValue({ user, isAuthenticated: Boolean(user), logout: vi.fn() })
}

function renderNavbar() {
  return render(
    <MemoryRouter>
      <UnreadCountProvider>
        <Navbar />
      </UnreadCountProvider>
    </MemoryRouter>,
  )
}

const flush = () => act(async () => {})
const navLink = () => screen.getByRole('link', { name: /^Bildirimler/ })

function setHidden(hidden) {
  Object.defineProperty(document, 'hidden', { configurable: true, get: () => hidden })
  document.dispatchEvent(new Event('visibilitychange'))
}

beforeEach(() => {
  vi.resetAllMocks()
  signIn(VERIFIED)
  getUnreadCount.mockResolvedValue({ unread_count: 3 })
})

afterEach(() => {
  delete document.hidden
})

describe('Menü sayacı', () => {
  it.each([
    [3, 'Bildirimler 3 okunmamış', '3'],
    [100, 'Bildirimler 99+ okunmamış', '99+'],
  ])('%i okunmamış → "%s"', async (count, name, text) => {
    getUnreadCount.mockResolvedValue({ unread_count: count })
    renderNavbar()
    await flush()
    expect(navLink()).toHaveAccessibleName(name)
    expect(navLink().querySelector('.badge-count')).toHaveTextContent(text)
  })

  it('okunmamış yoksa sayaç gösterilmez', async () => {
    getUnreadCount.mockResolvedValue({ unread_count: 0 })
    renderNavbar()
    await flush()
    expect(navLink()).toHaveAccessibleName('Bildirimler')
    expect(navLink().querySelector('.badge-count')).toBeNull()
  })

  it('doğrulanmamış hesap için istek atılmaz (uçlar 403 döner), sayaç yok', async () => {
    signIn({ ...VERIFIED, is_verified: false })
    renderNavbar()
    await flush()
    expect(getUnreadCount).not.toHaveBeenCalled()
    expect(navLink()).toHaveAccessibleName('Bildirimler')
  })

  it('giriş yapılmamışsa bildirim linki ve istek yok', async () => {
    signIn(null)
    renderNavbar()
    await flush()
    expect(getUnreadCount).not.toHaveBeenCalled()
    expect(screen.queryByRole('link', { name: /^Bildirimler/ })).not.toBeInTheDocument()
  })

  it('okuma hatası sessizdir; menüde hata gösterilmez', async () => {
    getUnreadCount.mockRejectedValue(new ApiError(500, null, { hadToken: true }))
    renderNavbar()
    await flush()
    expect(navLink()).toHaveAccessibleName('Bildirimler')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('Sayacın yenilenmesi', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  const advance = (ms) => act(() => vi.advanceTimersByTimeAsync(ms))

  it('dakikada bir yenilenir', async () => {
    renderNavbar()
    await flush()
    expect(getUnreadCount).toHaveBeenCalledTimes(1)
    getUnreadCount.mockResolvedValue({ unread_count: 4 })
    await advance(59 * 1000)
    expect(getUnreadCount).toHaveBeenCalledTimes(1)
    await advance(1000)
    expect(getUnreadCount).toHaveBeenCalledTimes(2)
    expect(navLink()).toHaveAccessibleName('Bildirimler 4 okunmamış')
  })

  it('sekme gizliyken istek atılmaz; sekmeye dönünce hemen yenilenir', async () => {
    renderNavbar()
    await flush()
    await act(async () => setHidden(true))
    await advance(3 * 60 * 1000)
    expect(getUnreadCount).toHaveBeenCalledTimes(1)
    getUnreadCount.mockResolvedValue({ unread_count: 7 })
    await act(async () => setHidden(false))
    expect(getUnreadCount).toHaveBeenCalledTimes(2)
    expect(navLink()).toHaveAccessibleName('Bildirimler 7 okunmamış')
  })

  it('hata olursa son bilinen değer korunur', async () => {
    renderNavbar()
    await flush()
    getUnreadCount.mockRejectedValue(new ApiError(0, null))
    await advance(60 * 1000)
    expect(navLink()).toHaveAccessibleName('Bildirimler 3 okunmamış')
  })

  it('çıkış yapınca sayaç sıfırlanır, istek iptal edilir, zamanlayıcı durur', async () => {
    const { rerender } = renderNavbar()
    await flush()
    const { signal } = getUnreadCount.mock.calls[0][0]
    signIn(null)
    rerender(
      <MemoryRouter>
        <UnreadCountProvider>
          <Navbar />
        </UnreadCountProvider>
      </MemoryRouter>,
    )
    expect(signal.aborted).toBe(true)
    await advance(5 * 60 * 1000)
    expect(getUnreadCount).toHaveBeenCalledTimes(1)
  })

  it('iptal edilen isteğin geç gelen yanıtı sayacı değiştirmez (çıkış + yeniden giriş)', async () => {
    let resolveLate
    getUnreadCount.mockReturnValueOnce(new Promise((resolve) => (resolveLate = resolve)))
    // Her seferinde yeni öğe: useAuth sahte olduğu için React aynı öğede yeniden çizmez.
    const tree = () => (
      <MemoryRouter>
        <UnreadCountProvider>
          <Navbar />
        </UnreadCountProvider>
      </MemoryRouter>
    )
    const { rerender } = render(tree())
    signIn(null)
    rerender(tree())
    signIn(VERIFIED)
    rerender(tree())
    await flush()
    expect(navLink()).toHaveAccessibleName('Bildirimler 3 okunmamış')
    await act(async () => resolveLate({ unread_count: 9 }))
    expect(navLink()).toHaveAccessibleName('Bildirimler 3 okunmamış')
  })
})

describe('useUnreadCount', () => {
  it('sağlayıcı yoksa sayaç 0, işlemler etkisiz', async () => {
    const { result } = renderHook(() => useUnreadCount())
    expect(result.current.unreadCount).toBe(0)
    await expect(result.current.refresh()).resolves.toBeUndefined()
    expect(() => result.current.setUnreadCount(5)).not.toThrow()
  })

  it('refresh sunucudan okur; doğrulanmamışsa istek atmaz', async () => {
    const wrapper = ({ children }) => <UnreadCountProvider>{children}</UnreadCountProvider>
    const { result } = renderHook(() => useUnreadCount(), { wrapper })
    await flush()
    getUnreadCount.mockResolvedValue({ unread_count: 8 })
    await act(() => result.current.refresh())
    expect(result.current.unreadCount).toBe(8)

    signIn({ ...VERIFIED, is_verified: false })
    const other = renderHook(() => useUnreadCount(), { wrapper })
    getUnreadCount.mockClear()
    await act(() => other.result.current.refresh())
    expect(getUnreadCount).not.toHaveBeenCalled()
    expect(other.result.current.unreadCount).toBe(0)
  })

  it('refresh hatası sayacı değiştirmez', async () => {
    const wrapper = ({ children }) => <UnreadCountProvider>{children}</UnreadCountProvider>
    const { result } = renderHook(() => useUnreadCount(), { wrapper })
    await flush()
    getUnreadCount.mockRejectedValue(new ApiError(500, null, { hadToken: true }))
    await act(() => result.current.refresh())
    expect(result.current.unreadCount).toBe(3)
  })
})
