// Mentör aramada puan ve "En az puan" filtresi (Faz 5, sorumlu: Berat).
// Arama testleri MentorSearch.test.jsx'te (Miraç); burada yalnızca puanlama eklemesi denenir.
// Süzme backend'de (min_rating); servis sahte olduğu için yanıtlar test içinde verilir.

import { render, screen, waitFor } from '@testing-library/react'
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

const ZEYNEP = mentor(2, 'Zeynep Arslan', 4.5, 13)
const CAN = mentor(3, 'Can Demir', 5, 23)
const ELIF = mentor(4, 'Elif Kaya', null, 0)

const names = () => screen.queryAllByRole('heading', { level: 3 }).map((h) => h.textContent)
const filterButton = (name) => screen.getByRole('button', { name })

async function searchFor(user, text) {
  render(
    <MemoryRouter>
      <MentorSearch />
    </MemoryRouter>,
  )
  await user.type(screen.getByLabelText('Ders adı'), text)
  await user.click(screen.getByRole('button', { name: 'Ara' }))
  await screen.findByText(/mentör bulundu/)
}

beforeEach(() => {
  searchMentors.mockReset()
  getCourses.mockResolvedValue([])
  searchMentors.mockResolvedValue([ZEYNEP, CAN, ELIF])
})

describe('kartta puan', () => {
  it('ortalama gelen değerle (0,5 adımı, virgüllü) ve sayıyla; puansız mentörde "Henüz değerlendirme yok"', async () => {
    await searchFor(userEvent.setup(), 'matematik')
    expect(screen.getByText('4,5')).toBeInTheDocument()
    expect(screen.getByText('(13 değerlendirme)')).toBeInTheDocument()
    expect(screen.getByText('Henüz değerlendirme yok')).toBeInTheDocument()
  })
})

describe('"En az puan" filtresi', () => {
  it('arama yapılmadan görünmez; aramadan sonra "Tümü" seçili gelir', async () => {
    render(
      <MemoryRouter>
        <MentorSearch />
      </MemoryRouter>,
    )
    expect(screen.queryByRole('group', { name: 'En az puan' })).not.toBeInTheDocument()
    const user = userEvent.setup()
    await user.type(screen.getByLabelText('Ders adı'), 'matematik')
    await user.click(screen.getByRole('button', { name: 'Ara' }))
    await screen.findByText(/mentör bulundu/)
    expect(filterButton('Tümü')).toHaveAttribute('aria-pressed', 'true')
    expect(searchMentors).toHaveBeenCalledWith('matematik', { signal: expect.any(AbortSignal) })
  })

  it('seçilince aynı ders min_rating ile yeniden aranır ve nedeni yazılır', async () => {
    const user = userEvent.setup()
    await searchFor(user, 'matematik')
    searchMentors.mockResolvedValue([ZEYNEP, CAN])
    await user.click(filterButton('4+'))
    expect(searchMentors).toHaveBeenLastCalledWith('matematik', {
      signal: expect.any(AbortSignal),
      minRating: 4,
    })
    expect(await screen.findByText('“matematik” için 4+ puanlı 2 mentör bulundu.')).toBeVisible()
    expect(names()).toEqual(['Zeynep Arslan', 'Can Demir'])
    expect(filterButton('4+')).toHaveAttribute('aria-pressed', 'true')
    expect(
      screen.getByText(
        'Yeterli değerlendirmesi (en az 3) olmayan mentörler puan filtresinde gösterilmez.',
      ),
    ).toBeInTheDocument()
  })

  it('seçili filtre sonraki aramalarda da gönderilir', async () => {
    const user = userEvent.setup()
    await searchFor(user, 'matematik')
    await user.click(filterButton('3,5+'))
    await waitFor(() => expect(searchMentors).toHaveBeenCalledTimes(2))
    await user.clear(screen.getByLabelText('Ders adı'))
    await user.type(screen.getByLabelText('Ders adı'), 'fizik')
    await user.click(screen.getByRole('button', { name: 'Ara' }))
    expect(searchMentors).toHaveBeenLastCalledWith('fizik', {
      signal: expect.any(AbortSignal),
      minRating: 3.5,
    })
  })

  it('filtreyle sonuç yoksa ayrı mesaj; "Tüm mentörleri göster" filtresiz yeniden arar', async () => {
    const user = userEvent.setup()
    await searchFor(user, 'matematik')
    searchMentors.mockResolvedValueOnce([])
    await user.click(filterButton('4,5+'))
    expect(await screen.findByText('Bu puan filtresine uyan mentör yok.')).toBeInTheDocument()
    expect(screen.queryByText('Sonuç bulunamadı')).not.toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tüm mentörleri göster' }))
    expect(await screen.findByText('“matematik” için 3 mentör bulundu.')).toBeInTheDocument()
    expect(searchMentors).toHaveBeenLastCalledWith('matematik', {
      signal: expect.any(AbortSignal),
    })
    expect(filterButton('Tümü')).toHaveAttribute('aria-pressed', 'true')
  })

  it('"Tüm mentörleri göster" sonrası klavye odağı "Tümü" düğmesinde kalır', async () => {
    const user = userEvent.setup()
    await searchFor(user, 'matematik')
    searchMentors.mockResolvedValueOnce([])
    await user.click(filterButton('4,5+'))
    await user.click(await screen.findByRole('button', { name: 'Tüm mentörleri göster' }))
    await screen.findByText('“matematik” için 3 mentör bulundu.')
    expect(filterButton('Tümü')).toHaveFocus()
  })

  it('yeni arama sürerken filtre seçilirse önceki ders değil, son istenen ders aranır', async () => {
    const user = userEvent.setup()
    await searchFor(user, 'matematik')
    searchMentors.mockImplementationOnce(() => new Promise(() => {})) // "fizik" yanıtı gelmez
    await user.clear(screen.getByLabelText('Ders adı'))
    await user.type(screen.getByLabelText('Ders adı'), 'fizik')
    await user.click(screen.getByRole('button', { name: 'Ara' }))
    await user.click(filterButton('4+'))
    expect(searchMentors).toHaveBeenLastCalledWith('fizik', {
      signal: expect.any(AbortSignal),
      minRating: 4,
    })
  })
})
