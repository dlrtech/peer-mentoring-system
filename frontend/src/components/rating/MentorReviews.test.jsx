// Randevu talebi sayfasındaki puan özeti ve öğrenci yorumları (Faz 5, sorumlu: Berat).

import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../services/api.js'
import * as reviewApi from '../../services/reviewApi.js'
import MentorReviews, { RatingSummary } from './MentorReviews.jsx'

vi.mock('../../services/reviewApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  listMentorReviews: vi.fn(),
}))

const RATED = { mentor_id: 3, full_name: 'Can Demir', average_rating: 4.83, review_count: 23 }
const UNRATED = { mentor_id: 4, full_name: 'Elif Kaya', average_rating: null, review_count: 0 }

const review = (id, rating, comment) => ({
  id,
  rating,
  comment,
  created_at: '2026-12-10T09:00:00Z',
})

const page = (items, hasMore) => ({ items, limit: 5, offset: 0, has_more: hasMore })

beforeEach(() => {
  reviewApi.listMentorReviews.mockReset()
})

describe('puan özeti', () => {
  it('ortalamayı bir ondalık ve virgülle, sayıyı yorumlara bağlantı olarak gösterir', () => {
    render(<RatingSummary mentor={RATED} />)
    expect(screen.getByText('4,8')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '23 değerlendirme' })).toHaveAttribute(
      'href',
      '#ogrenci-yorumlari',
    )
  })

  it('3\'ten az değerlendirmede ortalama gösterilmez, "yeterli değerlendirme yok" yazar', () => {
    render(<RatingSummary mentor={{ ...UNRATED, review_count: 2 }} />)
    expect(screen.getByText('Henüz yeterli değerlendirme yok')).toBeInTheDocument()
  })

  it('değerlendirme yoksa bunu söyler', () => {
    render(<RatingSummary mentor={UNRATED} />)
    expect(screen.getByText('Henüz değerlendirme yok')).toBeInTheDocument()
  })
})

describe('yorum listesi', () => {
  it('değerlendirmesi olmayan mentörde bölüm çizilmez, istek atılmaz', () => {
    const { container } = render(<MentorReviews mentor={UNRATED} />)
    expect(container).toBeEmptyDOMElement()
    expect(reviewApi.listMentorReviews).not.toHaveBeenCalled()
  })

  it('yorumları puan, tarih ve metinle listeler; yorumsuz değerlendirmede metin yok', async () => {
    reviewApi.listMentorReviews.mockResolvedValue(
      page([review(1, 5, 'Çok faydalıydı.'), review(2, 4, null)], false),
    )
    render(<MentorReviews mentor={RATED} />)
    const items = await screen.findAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('5 üzerinden 5 puan10 Aralık 2026Çok faydalıydı.')
    expect(items[1]).toHaveTextContent('5 üzerinden 4 puan10 Aralık 2026')
    expect(within(items[1]).queryByRole('paragraph')).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Daha fazla yorum göster' }),
    ).not.toBeInTheDocument()
  })

  it('"Daha fazla yorum göster" sonraki sayfayı ekler', async () => {
    reviewApi.listMentorReviews
      .mockResolvedValueOnce(page([review(1, 5, 'Bir')], true))
      .mockResolvedValueOnce({ ...page([review(2, 4, 'İki')], false), offset: 5 })
    const user = userEvent.setup()
    render(<MentorReviews mentor={RATED} />)
    await user.click(await screen.findByRole('button', { name: 'Daha fazla yorum göster' }))
    expect(await screen.findByText('İki')).toBeInTheDocument()
    expect(screen.getByText('Bir')).toBeInTheDocument()
    expect(reviewApi.listMentorReviews).toHaveBeenLastCalledWith(
      3,
      { limit: 5, offset: 5 },
      expect.any(Object),
    )
  })

  it('yüklenemezse hata ve "Tekrar dene"', async () => {
    reviewApi.listMentorReviews
      .mockRejectedValueOnce(new ApiError(500))
      .mockResolvedValueOnce(page([review(1, 5, 'Sonunda')], false))
    const user = userEvent.setup()
    render(<MentorReviews mentor={RATED} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Yorumlar yüklenemedi.')
    await user.click(screen.getByRole('button', { name: 'Tekrar dene' }))
    expect(await screen.findByText('Sonunda')).toBeInTheDocument()
  })
})
