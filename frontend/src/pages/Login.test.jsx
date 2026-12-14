// Giriş ekranının yönlendirme bilgisi (loginNotice). Oturum sahte (vi.mock).

import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { useAuth } from '../auth/AuthContext.jsx'
import Login from './Login.jsx'

vi.mock('../auth/AuthContext.jsx', () => ({ useAuth: vi.fn() }))

beforeEach(() => {
  useAuth.mockReturnValue({ login: vi.fn(), isAuthenticated: false })
})

function renderWithState(state) {
  render(
    <MemoryRouter initialEntries={[{ pathname: '/login', state }]}>
      <Login />
    </MemoryRouter>,
  )
}

describe('Giriş bilgi mesajı', () => {
  it('oturum süresi dolunca bunu söyler', () => {
    renderWithState({ sessionExpired: true })
    expect(screen.getByRole('status')).toHaveTextContent('Oturumunun süresi doldu.')
  })

  it('parola değişince oturumların kapatıldığını söyler', () => {
    renderWithState({ passwordChanged: true })
    expect(screen.getByRole('status')).toHaveTextContent('Parolan değiştirildi.')
  })

  it('doğrudan gelindiğinde bilgi göstermez', () => {
    renderWithState(null)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })
})
