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

  it('baş harfli avatarı ekran okuyucudan gizler', () => {
    const { container } = renderInRouter(<MentorCard mentor={MENTOR} />)
    const avatar = container.querySelector('.avatar')
    expect(avatar).toHaveTextContent('CD')
    expect(avatar).toHaveAttribute('aria-hidden', 'true')
  })

  it('highlight ile eşleşen dersleri öne alır ve işaretler', () => {
    const mentor = {
      ...MENTOR,
      courses: [{ id: 2, code: 'BYM224', name: 'Veri Yapıları' }, ...MENTOR.courses],
    }
    renderInRouter(<MentorCard mentor={mentor} highlight="görüntü" />)
    const items = screen.getAllByRole('listitem')
    expect(items.map((item) => item.textContent)).toEqual([
      'BYM222 · Görüntü İşleme',
      'BYM452 · Görüntü İşleme',
      'BYM224 · Veri Yapıları',
    ])
    expect(items.filter((item) => item.hasAttribute('data-match'))).toHaveLength(2)
  })
})
