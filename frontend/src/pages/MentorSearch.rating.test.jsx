// Mentör aramada puan ve "En az puan" filtresi (Faz 5, sorumlu: Berat).
// Arama testleri MentorSearch.test.jsx'te (Miraç); burada yalnızca puanlama eklemesi denenir.

import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { getCourses, searchMentors } from '../services/mentorApi.js'
import MentorSearch from './MentorSearch.jsx'

vi.mock('../services/mentorApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  searchMentors: vi.fn(),
  getCourses: vi.fn(),
}))

const mentor = (id, name, average, count) => ({
  mentor_id: id,
  full_name: name,
  department: 'Bilgisayar Mühendisliği',
  bio: null,
  average_rating: average,
  review_count: count,
  courses: [{ id: 1, code: 'BYM105', name: 'Matematik I' }],
})

const RESULTS = [
  mentor(2, 'Zeynep Arslan', 4.46, 13),
  mentor(3, 'Can Demir', 4.83, 23),
  mentor(4, 'Elif Kaya', null, 0),
]

const names = () => screen.queryAllByRole('heading', { level: 3 }).map((h) => h.textContent)

async function searchFor(user, text) {
  render(
    <MemoryRouter>
      <MentorSearch />
    </MemoryRouter>,
  )
  await user.type(screen.getByLabelText('Ders adı'), text)
  await user.click(screen.getByRole('button', { name: 'Ara' }))
  await screen.findByText(/mentor bulundu/)
}

beforeEach(() => {
  getCourses.mockResolvedValue([])
  searchMentors.mockResolvedValue(RESULTS)
})

describe('kartta puan', () => {
  it('ortalama bir ondalık ve sayıyla; puansız mentörde "Henüz değerlendirme yok"', async () => {
    await searchFor(userEvent.setup(), 'matematik')
    expect(screen.getByText('4,5')).toBeInTheDocument()
    expect(screen.getByText('(13 değerlendirme)')).toBeInTheDocument()
    expect(screen.getByText('Henüz değerlendirme yok')).toBeInTheDocument()
  })
})

describe('"En az puan" filtresi', () => {
  it('başta "Tümü" seçili ve herkes listelenir', async () => {
    await searchFor(userEvent.setup(), 'matematik')
    expect(screen.getByRole('button', { name: 'Tümü' })).toHaveAttribute('aria-pressed', 'true')
    expect(names()).toEqual(['Zeynep Arslan', 'Can Demir', 'Elif Kaya'])
  })

  it('seçilince puansız mentör gizlenir ve nedeni yazılır; yeni istek atılmaz', async () => {
    const user = userEvent.setup()
    await searchFor(user, 'matematik')
    await user.click(screen.getByRole('button', { name: '4+' }))
    expect(names()).toEqual(['Zeynep Arslan', 'Can Demir'])
    expect(
      screen.getByText('Henüz değerlendirmesi olmayan mentörler puan filtresinde gösterilmez.'),
    ).toBeInTheDocument()
    expect(screen.getByText('“matematik” için 3 mentordan 2 tanesi 4+ puanlı.')).toBeInTheDocument()
    expect(searchMentors).toHaveBeenCalledTimes(1)
  })

  it('ham ortalamaya uygulanır: 4,46 (ekranda 4,5) 4,5+ filtresinde çıkmaz', async () => {
    const user = userEvent.setup()
    await searchFor(user, 'matematik')
    await user.click(screen.getByRole('button', { name: '4,5+' }))
    expect(names()).toEqual(['Can Demir'])
  })

  it('uyan mentör yoksa söyler; "Tüm mentorları göster" filtreyi kaldırır', async () => {
    searchMentors.mockResolvedValue([RESULTS[2]])
    const user = userEvent.setup()
    await searchFor(user, 'matematik')
    await user.click(screen.getByRole('button', { name: '3+' }))
    expect(screen.getByText('Bu puan filtresine uyan mentor yok.')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tüm mentorları göster' }))
    expect(names()).toEqual(['Elif Kaya'])
  })
})
