// Giriş / kayıt düzeni testleri (sorumlu: Berat).
// Sol panel ve form aynı sayfada; formun davranışı değişmeden kalır.

import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuth } from '../../auth/AuthContext.jsx'
import Login from '../../pages/Login.jsx'
import Register from '../../pages/Register.jsx'
import AuthLayout from './AuthLayout.jsx'

vi.mock('../../auth/AuthContext.jsx', () => ({ useAuth: vi.fn() }))

const renderInRouter = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>)
const aside = () => screen.getByRole('complementary', { name: 'Akran Mentörlük hakkında' })

beforeEach(() => {
  useAuth.mockReturnValue({ login: vi.fn(), isAuthenticated: false })
})

describe('AuthLayout', () => {
  it('başlığı, maddeleri, görseli ve içeriği gösterir', () => {
    renderInRouter(
      <AuthLayout title="Merhaba." points={['Bir', 'İki']}>
        <p>Form</p>
      </AuthLayout>,
    )
    expect(within(aside()).getByText('Merhaba.')).toBeInTheDocument()
    expect(
      within(aside())
        .getAllByRole('listitem')
        .map((li) => li.textContent),
    ).toEqual(['Bir', 'İki'])
    expect(within(aside()).getByRole('img', { name: /tek hesapta/ })).toBeInTheDocument()
    expect(screen.getByRole('main')).toContainElement(screen.getByText('Form'))
  })
})

describe('Giriş ve kayıt ekranları düzende', () => {
  it('Giriş yap: tek h1, yan panel ve kayıt bağlantısı', () => {
    renderInRouter(<Login />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1, name: 'Giriş yap' })).toBeInTheDocument()
    expect(within(aside()).getByText('Tekrar hoş geldin.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Kayıt ol' })).toHaveAttribute('href', '/register')
  })

  it('Giriş yap: boş gönderimde alan hataları değişmeden çalışır', async () => {
    renderInRouter(<Login />)
    await userEvent.click(screen.getByRole('button', { name: 'Giriş yap' }))
    expect(screen.getByText('E-posta adresini yaz.')).toBeInTheDocument()
    expect(screen.getByLabelText('E-posta')).toHaveFocus()
  })

  it('Kayıt ol: tek h1, yan panel ve giriş bağlantısı', () => {
    renderInRouter(<Register />)
    expect(screen.getAllByRole('heading', { level: 1 })).toHaveLength(1)
    expect(screen.getByRole('heading', { level: 1, name: 'Kayıt ol' })).toBeInTheDocument()
    expect(within(aside()).getAllByRole('listitem')).toHaveLength(3)
    expect(screen.getByRole('link', { name: 'Giriş yap' })).toHaveAttribute('href', '/login')
  })
})
