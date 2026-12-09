// MentorCard testleri (sorumlu: Miraç).

import { render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router-dom'
import { describe, expect, it } from 'vitest'
import MentorCard from './MentorCard.jsx'

// Kart bağlantı (Link) içerebildiği için bileşen Router içinde çizilir.
const renderInRouter = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>)

const MENTOR = {
  mentor_id: 3,
  full_name: 'Can Demir',
  department: 'Bilgisayar Mühendisliği',
  bio: 'Veri yapıları konusunda yardımcı olurum.',
  courses: [
    { id: 6, code: 'BYM222', name: 'Görüntü İşleme' },
    { id: 7, code: 'BYM452', name: 'Görüntü İşleme' },
  ],
}

describe('MentorCard', () => {
  it('ad, bölüm, tanıtım ve dersleri "KOD · Ad" biçiminde gösterir', () => {
    renderInRouter(<MentorCard mentor={MENTOR} />)
    expect(screen.getByRole('heading', { name: 'Can Demir' })).toBeInTheDocument()
    expect(screen.getByText('Bilgisayar Mühendisliği')).toBeInTheDocument()
    expect(screen.getByText('Veri yapıları konusunda yardımcı olurum.')).toBeInTheDocument()
    // Aynı adlı iki ders kodlarıyla ayrılır.
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'BYM222 · Görüntü İşleme',
      'BYM452 · Görüntü İşleme',
    ])
    // Ekran okuyucu için ders listesinin başlığı
    expect(screen.getByText('Verdiği dersler:')).toHaveClass('visually-hidden')
  })

  it.each([
    ['boş liste', []],
    ['alan yok', undefined],
  ])('ders %s ise ders listesi çizilmez', (_, courses) => {
    renderInRouter(<MentorCard mentor={{ ...MENTOR, courses }} />)
    expect(screen.queryByRole('list')).not.toBeInTheDocument()
    expect(screen.queryByText('Verdiği dersler:')).not.toBeInTheDocument()
  })
})
