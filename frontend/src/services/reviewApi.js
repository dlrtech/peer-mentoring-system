// Mentör yorumları (Faz 5, sorumlu: Berat). Değerlendirme gönderme appointmentApi.js'dedir
// (POST /appointments/{id}/reviews), çünkü randevunun alt kaynağıdır.
//
// Örnek veri modu: frontend/.env içine VITE_USE_MOCK=true yazılırsa backend olmadan çalışır.

import { api, ApiError } from './api.js'

const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true'

export const REVIEWS_PAGE_SIZE = 5

const realApi = {
  listMentorReviews: (mentorId, { limit = REVIEWS_PAGE_SIZE, offset = 0 } = {}, options) => {
    const params = new URLSearchParams({ limit: String(limit), offset: String(offset) })
    return api.get(`/mentors/${encodeURIComponent(mentorId)}/reviews?${params}`, options)
  },
}

// --- Örnek veri (yalnızca VITE_USE_MOCK=true iken) ---

const DAY = 24 * 60 * 60 * 1000
const daysAgo = (days) => new Date(Date.now() - days * DAY).toISOString()

// Öğrenci adı ve kimliği dönmez. Hesabını kapatan öğrencinin yorumu null gelir, puanı kalır.
const mockComments = [
  [5, 'Bağlı listeleri çizerek anlattı, sınav öncesi çok işime yaradı.', 2],
  [5, null, 4],
  [4, 'Sorularıma sabırla cevap verdi. Biraz daha örnek çözebilirdik.', 6],
  [5, 'Ödevdeki hatamı birlikte bulduk, mantığını da açıkladı.', 9],
  [5, null, 12],
  [4, 'Yığın ve kuyruk konusunu ilk kez gerçekten anladım.', 15],
  [5, 'Çok hazırlıklı geldi.', 20],
]

const mockReviews = {
  3: mockComments.map(([rating, comment, days], index) => ({
    id: 100 + index,
    rating,
    comment,
    created_at: daysAgo(days),
  })),
}

const delay = (ms = 300) => new Promise((resolve) => setTimeout(resolve, ms))

const mockApi = {
  async listMentorReviews(mentorId, { limit = REVIEWS_PAGE_SIZE, offset = 0 } = {}) {
    await delay()
    if (![2, 3, 4].includes(Number(mentorId))) {
      throw new ApiError(404, 'Mentör bulunamadı.', { hadToken: true })
    }
    const items = mockReviews[mentorId] ?? []
    return {
      items: structuredClone(items.slice(offset, offset + limit)),
      limit,
      offset,
      has_more: offset + limit < items.length,
    }
  },
}

const source = USE_MOCK ? mockApi : realApi

// GET /mentors/{mentor_id}/reviews?limit&offset → { items: [{ id, rating, comment, created_at }],
// limit, offset, has_more }. En yeniler önce.
export const listMentorReviews = (mentorId, page, options) =>
  source.listMentorReviews(mentorId, page, options)
