// Hesabım sayfası testleri (Faz 5, sorumlu: Dilara). Servis ve oturum sahte (vi.mock).

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuth } from '../auth/AuthContext.jsx'
import * as accountApi from '../services/accountApi.js'
import { ApiError } from '../services/api.js'
import Account from './Account.jsx'
import Login from './Login.jsx'

vi.mock('../auth/AuthContext.jsx', () => ({ useAuth: vi.fn() }))
vi.mock('../services/accountApi.js', () => ({
  updateProfile: vi.fn(),
  changePassword: vi.fn(),
  deleteAccount: vi.fn(),
}))

const refreshUser = vi.fn()
const logout = vi.fn()

beforeEach(() => {
  vi.clearAllMocks()
  useAuth.mockReturnValue({
    user: { id: 1, full_name: 'Ayşe Yılmaz', email: 'ayse@ornek.edu.tr' },
    refreshUser,
    logout,
  })
})

function setup() {
  render(
    <MemoryRouter>
      <Account />
    </MemoryRouter>,
  )
  return userEvent.setup()
}

async function fillPasswords(user, current, next, repeat = next) {
  await user.type(screen.getByLabelText('Mevcut parola'), current)
  await user.type(screen.getByLabelText('Yeni parola'), next)
  await user.type(screen.getByLabelText('Yeni parola (tekrar)'), repeat)
  await user.click(screen.getByRole('button', { name: 'Parolayı değiştir' }))
}

describe('Hesabım', () => {
  it('ad soyadı günceller ve oturumdaki kullanıcıyı yeniler', async () => {
    accountApi.updateProfile.mockResolvedValue({})
    const user = setup()

    const input = screen.getByLabelText('Ad soyad')
    await user.clear(input)
    await user.type(input, 'Ayşe Demir')
    await user.click(screen.getByRole('button', { name: 'Kaydet' }))

    expect(accountApi.updateProfile).toHaveBeenCalledWith('Ayşe Demir')
    expect(await screen.findByText('Ad soyad güncellendi.')).toBeInTheDocument()
    expect(refreshUser).toHaveBeenCalled()
  })

  it('yeni parolalar uyuşmazsa istek göndermez', async () => {
    const user = setup()

    await fillPasswords(user, 'EskiParola1', 'YeniParola1', 'YeniParola2')

    expect(screen.getByRole('alert')).toHaveTextContent('birbiriyle aynı değil')
    expect(accountApi.changePassword).not.toHaveBeenCalled()
  })

  it('yanlış mevcut parolada anlaşılır mesaj gösterir', async () => {
    accountApi.changePassword.mockRejectedValue(new ApiError(400, 'Mevcut parola hatalı.'))
    const user = setup()

    await fillPasswords(user, 'yanlis-parola', 'YeniParola1')

    expect(await screen.findByRole('alert')).toHaveTextContent('Mevcut parola hatalı.')
  })

  it('parola değişince oturumu kapatıp girişe yönlendirir (eski token geçersiz)', async () => {
    accountApi.changePassword.mockResolvedValue({})
    const user = setup()

    await fillPasswords(user, 'EskiParola1', 'YeniParola1')

    expect(accountApi.changePassword).toHaveBeenCalledWith({
      currentPassword: 'EskiParola1',
      newPassword: 'YeniParola1',
    })
    await vi.waitFor(() => expect(logout).toHaveBeenCalled())
  })

  it('parola değişince giriş sayfasına gidip bilgi mesajını gösterir', async () => {
    accountApi.changePassword.mockResolvedValue({})
    render(
      <MemoryRouter initialEntries={['/hesabim']}>
        <Routes>
          <Route path="/hesabim" element={<Account />} />
          <Route path="/login" element={<Login />} />
        </Routes>
      </MemoryRouter>,
    )
    const user = userEvent.setup()

    await fillPasswords(user, 'EskiParola1', 'YeniParola1')

    expect(await screen.findByRole('status')).toHaveTextContent(
      'Parolan değiştirildi. Güvenlik için tüm oturumların kapatıldı',
    )
    expect(screen.queryByLabelText('Mevcut parola')).not.toBeInTheDocument()
  })

  it('hesabı onay ve parola olmadan kapatmaz', async () => {
    const user = setup()

    await user.click(screen.getByRole('button', { name: 'Hesabımı kapatmak istiyorum' }))
    await user.click(screen.getByRole('button', { name: 'Hesabımı kalıcı olarak kapat' }))

    expect(accountApi.deleteAccount).not.toHaveBeenCalled()
  })

  it('hesap kapanınca oturumu sonlandırır', async () => {
    accountApi.deleteAccount.mockResolvedValue({})
    const user = setup()

    await user.click(screen.getByRole('button', { name: 'Hesabımı kapatmak istiyorum' }))
    await user.type(screen.getByLabelText('Onaylamak için parolan'), 'GucluParola123')
    await user.click(screen.getByRole('button', { name: 'Hesabımı kalıcı olarak kapat' }))

    expect(accountApi.deleteAccount).toHaveBeenCalledWith('GucluParola123')
    await vi.waitFor(() => expect(logout).toHaveBeenCalled())
  })
})
