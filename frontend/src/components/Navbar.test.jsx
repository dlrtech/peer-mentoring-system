// Navbar testleri (sorumlu: Berat).
// - Misafir ve oturumlu link grupları, aktif link
// - Kullanıcı menüsü: aç/kapa, Escape, dışarı tıklama, çıkış
// - Dar ekran menü düğmesi: aria-expanded ve linke tıklayınca kapanma

import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuth } from '../auth/AuthContext.jsx'
import { useUnreadCount } from '../notifications/UnreadCountContext.jsx'
import Navbar from './Navbar.jsx'

vi.mock('../auth/AuthContext.jsx', () => ({ useAuth: vi.fn() }))
vi.mock('../notifications/UnreadCountContext.jsx', () => ({ useUnreadCount: vi.fn() }))

const USER = { id: 1, full_name: 'Ayşe Yılmaz', email: 'ayse@ornek.edu.tr', is_verified: true }

function renderNavbar({ user = USER, path = '/', unread = 0 } = {}) {
  const logout = vi.fn()
  useAuth.mockReturnValue({ user, isAuthenticated: Boolean(user), logout })
  useUnreadCount.mockReturnValue({ unreadCount: unread })
  render(
    <MemoryRouter initialEntries={[path]}>
      <Navbar />
      <p>Sayfa içeriği</p>
    </MemoryRouter>,
  )
  return { logout }
}

const accountButton = () => screen.getByRole('button', { name: /^Hesap:/ })
const menuButton = () => screen.getByRole('button', { name: 'Menü' })

describe('Navbar', () => {
  beforeEach(() => vi.clearAllMocks())

  it('misafire giriş ve kayıt linklerini gösterir', () => {
    renderNavbar({ user: null })
    expect(screen.getByRole('link', { name: 'Giriş yap' })).toHaveAttribute('href', '/login')
    expect(screen.getByRole('link', { name: 'Kayıt ol' })).toHaveAttribute('href', '/register')
    expect(screen.queryByRole('button', { name: 'Menü' })).not.toBeInTheDocument()
  })

  it('oturumlu kullanıcıya linkleri "Ders al" ve "Ders ver" gruplarında gösterir', () => {
    renderNavbar()
    const learn = screen.getByRole('list', { name: 'Ders al' })
    const teach = screen.getByRole('list', { name: 'Ders ver' })
    expect(within(learn).getByRole('link', { name: 'Mentör ara' })).toBeInTheDocument()
    expect(within(learn).getByRole('link', { name: 'Randevularım' })).toBeInTheDocument()
    expect(within(teach).getByRole('link', { name: 'Mentör profilim' })).toBeInTheDocument()
    expect(within(teach).getByRole('link', { name: 'Mentör takvimi' })).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Bildirimler' })).toBeInTheDocument()
  })

  it('bulunulan sayfanın linkini aktif işaretler', () => {
    renderNavbar({ path: '/randevularim' })
    expect(screen.getByRole('link', { name: 'Randevularım' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  it('okunmamış bildirim sayısını rozette gösterir', () => {
    renderNavbar({ unread: 3 })
    expect(screen.getByRole('link', { name: 'Bildirimler 3 okunmamış' })).toBeInTheDocument()
  })

  it('avatarda baş harfleri gösterir, menü açılınca ad, e-posta ve çıkış görünür', async () => {
    renderNavbar()
    const button = accountButton()
    expect(button).toHaveTextContent('AY')
    expect(button).toHaveAttribute('aria-expanded', 'false')
    expect(screen.queryByRole('button', { name: 'Çıkış yap' })).not.toBeInTheDocument()

    await userEvent.click(button)

    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByText('ayse@ornek.edu.tr')).toBeVisible()
    expect(screen.getByRole('button', { name: 'Çıkış yap' })).toBeVisible()
  })

  it('kullanıcı menüsü Escape ile kapanır ve odak düğmeye döner', async () => {
    renderNavbar()
    await userEvent.click(accountButton())
    await userEvent.keyboard('{Escape}')
    expect(accountButton()).toHaveAttribute('aria-expanded', 'false')
    expect(accountButton()).toHaveFocus()
  })

  it('kullanıcı menüsü dışarı tıklanınca kapanır', async () => {
    renderNavbar()
    await userEvent.click(accountButton())
    await userEvent.click(screen.getByText('Sayfa içeriği'))
    expect(accountButton()).toHaveAttribute('aria-expanded', 'false')
  })

  it("kullanıcı menüsünde Çıkış yap'ın üstünde Hesabım vardır; tıklanınca menü kapanır", async () => {
    renderNavbar()
    await userEvent.click(accountButton())
    const link = screen.getByRole('link', { name: 'Hesabım' })
    expect(link).toHaveAttribute('href', '/hesabim')
    const logout = screen.getByRole('button', { name: 'Çıkış yap' })
    expect(link.compareDocumentPosition(logout) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy()

    await userEvent.click(link)
    expect(accountButton()).toHaveAttribute('aria-expanded', 'false')
  })

  it('Çıkış yap oturumu kapatır', async () => {
    const { logout } = renderNavbar()
    await userEvent.click(accountButton())
    await userEvent.click(screen.getByRole('button', { name: 'Çıkış yap' }))
    expect(logout).toHaveBeenCalledOnce()
  })

  it('menü düğmesi paneli açar; bir linke tıklanınca panel kapanır', async () => {
    renderNavbar()
    const button = menuButton()
    expect(button).toHaveAttribute('aria-expanded', 'false')

    await userEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')

    await userEvent.click(screen.getByRole('link', { name: 'Mentör ara' }))
    expect(button).toHaveAttribute('aria-expanded', 'false')
  })

  it('kullanıcı menüsü açılınca link paneli kapanır', async () => {
    renderNavbar()
    await userEvent.click(menuButton())
    await userEvent.click(accountButton())
    expect(menuButton()).toHaveAttribute('aria-expanded', 'false')
    expect(accountButton()).toHaveAttribute('aria-expanded', 'true')
  })
})
