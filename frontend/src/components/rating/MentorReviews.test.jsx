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

const RATED = { mentor_id: 3, full_name: 'Can Demir', average_rating: 4.5, review_count: 23 }
const UNRATED = { mentor_id: 4, full_name: 'Elif Kaya', average_rating: null, review_count: 0 }

// Gizlilik (§25): tekil puan ve id yok, tarih yalnızca ay.
const review = (comment, created_at = '2026-12') => ({ comment, created_at })

const page = (items, hasMore) => ({ items, limit: 5, offset: 0, has_more: hasMore })

beforeEach(() => {
  reviewApi.listMentorReviews.mockReset()
})

describe('puan özeti', () => {
  it('ortalamayı gelen 0,5 adımlı değerle, virgülle ve tek basamakla, sayıyı yorumlara bağlantı olarak gösterir', () => {
    render(<RatingSummary mentor={RATED} />)
    expect(screen.getByText('4,5')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: '23 değerlendirme' })).toHaveAttribute(
      'href',
      '#ogrenci-yorumlari',
    )
  })

  it('bağlantı adresi değiştirmeden yorumlar başlığına odaklanır (rota durumu kaybolmaz, M1)', async () => {
    reviewApi.listMentorReviews.mockResolvedValue(page([review('Çok faydalıydı.')], false))
    const user = userEvent.setup()
    render(
      <>
        <RatingSummary mentor={RATED} />
        <MentorReviews mentor={RATED} />
      </>,
    )
    await screen.findByText('Çok faydalıydı.')
    const hashBefore = window.location.hash
    await user.click(screen.getByRole('link', { name: '23 değerlendirme' }))
    expect(screen.getByRole('heading', { name: 'Öğrenci yorumları' })).toHaveFocus()
    // Düz hash gezintisi yeni geçmiş kaydı açıp talep sayfasındaki mentör bilgisini siliyordu.
    expect(window.location.hash).toBe(hashBefore)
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

  it('yorumları metin ve ayla listeler; tekil puan gösterilmez', async () => {
    reviewApi.listMentorReviews.mockResolvedValue(
      page([review('Çok faydalıydı.'), review('Sabırlıydı.', '2026-11')], false),
    )
    render(<MentorReviews mentor={RATED} />)
    const items = await screen.findAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('Çok faydalıydı.Aralık 2026')
    expect(items[1]).toHaveTextContent('Sabırlıydı.Kasım 2026')
    expect(within(items[0]).queryByText(/üzerinden/)).not.toBeInTheDocument()
    expect(
      screen.queryByRole('button', { name: 'Daha fazla yorum göster' }),
    ).not.toBeInTheDocument()
  })

  it('yazılı yorum yoksa (liste boş) bunu söyler', async () => {
    reviewApi.listMentorReviews.mockResolvedValue(page([], false))
    render(<MentorReviews mentor={RATED} />)
    expect(await screen.findByText('Henüz yazılı yorum yok.')).toBeInTheDocument()
  })

  it('"Daha fazla yorum göster" sonraki sayfayı ekler', async () => {
    reviewApi.listMentorReviews
      .mockResolvedValueOnce(page([review('Bir')], true))
      .mockResolvedValueOnce({ ...page([review('İki')], false), offset: 5 })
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

  it('sonraki sayfa yüklenemezse aynı sayfa yeniden istenir, sayfa atlanmaz', async () => {
    reviewApi.listMentorReviews
      .mockResolvedValueOnce(page([review('Bir')], true))
      .mockRejectedValueOnce(new ApiError(500))
      .mockResolvedValueOnce({ ...page([review('İki')], false), offset: 5 })
    const user = userEvent.setup()
    render(<MentorReviews mentor={RATED} />)
    await user.click(await screen.findByRole('button', { name: 'Daha fazla yorum göster' }))
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Daha fazla yorum göster' }))
    expect(await screen.findByText('İki')).toBeInTheDocument()
    const offsets = reviewApi.listMentorReviews.mock.calls.map((call) => call[1].offset)
    expect(offsets).toEqual([0, 5, 5])
  })

  it('mentör değişince önceki mentörün yorumları ve sayfalama sıfırlanır', async () => {
    reviewApi.listMentorReviews
      .mockResolvedValueOnce(page([review('Eski mentör yorumu')], true))
      .mockResolvedValueOnce(page([review('Yeni mentör yorumu')], false))
    const { rerender } = render(<MentorReviews mentor={RATED} />)
    expect(await screen.findByText('Eski mentör yorumu')).toBeInTheDocument()
    rerender(<MentorReviews mentor={{ ...RATED, mentor_id: 7, full_name: 'Başka Mentör' }} />)
    expect(await screen.findByText('Yeni mentör yorumu')).toBeInTheDocument()
    expect(screen.queryByText('Eski mentör yorumu')).not.toBeInTheDocument()
    expect(reviewApi.listMentorReviews).toHaveBeenLastCalledWith(
      7,
      { limit: 5, offset: 0 },
      expect.any(Object),
    )
  })

  it('yüklenemezse hata ve "Tekrar dene"', async () => {
    reviewApi.listMentorReviews
      .mockRejectedValueOnce(new ApiError(500))
      .mockResolvedValueOnce(page([review('Sonunda')], false))
    const user = userEvent.setup()
    render(<MentorReviews mentor={RATED} />)
    expect(await screen.findByRole('alert')).toHaveTextContent('Yorumlar yüklenemedi.')
    await user.click(screen.getByRole('button', { name: 'Tekrar dene' }))
    expect(await screen.findByText('Sonunda')).toBeInTheDocument()
  })
})
