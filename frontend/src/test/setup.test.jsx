// Kurulum kontrolü: Vitest, jsdom ve jest-dom birlikte çalışıyor mu?
import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'

describe('test kurulumu', () => {
  it('jsdom ortamında DOM eşleştiricileri çalışır', () => {
    document.body.innerHTML = '<p>Merhaba</p>'
    expect(document.querySelector('p')).toHaveTextContent('Merhaba')
  })

  it('React bileşeni çizilip ekrandan bulunabilir', () => {
    render(<h1>Akran Mentörlük</h1>)
    expect(screen.getByRole('heading', { name: 'Akran Mentörlük' })).toBeInTheDocument()
  })

  it('testler gerçek API modunda çalışır', () => {
    expect(import.meta.env.VITE_USE_MOCK).toBe('false')
  })
})
