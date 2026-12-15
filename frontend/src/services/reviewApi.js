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

// Gizlilik (§25): tekil puan ve kimlik dönmez, tarih ay olarak gelir ("YYYY-MM"), yalnızca
// yorum metni olanlar listelenir. Mentörün 3'ten az değerlendirmesi varsa liste boştur.
const mockComments = [
  ['Bağlı listeleri çizerek anlattı, sınav öncesi çok işime yaradı.', '2026-12'],
  ['Sorularıma sabırla cevap verdi. Biraz daha örnek çözebilirdik.', '2026-12'],
  ['Ödevdeki hatamı birlikte bulduk, mantığını da açıkladı.', '2026-11'],
  ['Yığın ve kuyruk konusunu ilk kez gerçekten anladım.', '2026-11'],
  ['Çok hazırlıklı geldi.', '2026-10'],
]

const mockReviews = {
  3: mockComments.map(([comment, created_at]) => ({ comment, created_at })),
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

// GET /mentors/{mentor_id}/reviews?limit&offset → { items: [{ comment, created_at: "YYYY-MM" }],
// limit, offset, has_more }. Kimliği doğrulanmış kullanıcı ister; tekil puan dönmez (§25).
export const listMentorReviews = (mentorId, page, options) =>
  source.listMentorReviews(mentorId, page, options)
