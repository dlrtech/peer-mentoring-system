// Bildirim istekleri (sorumlu: Miraç). Sözleşme: docs/api-contract.md §16.
// Tüm istekler Berat'ın ortak api.js katmanından geçer; token ve hata mesajları orada yönetilir.
//
// Örnek veri modu (VITE_USE_MOCK=true): backend hazır olmadan ekranı denemek için
// sözleşmedeki kurallar (sayfalama, has_more, 404, okundu işaretleme) bellekte uygulanır.

import { api, ApiError } from './api.js'

const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true'

export const PAGE_SIZE = 20

// --- Gerçek API ---

const realApi = {
  listNotifications: ({ limit = PAGE_SIZE, offset = 0 } = {}, options) =>
    api.get(`/notifications?limit=${limit}&offset=${offset}`, options),
  getUnreadCount: (options) => api.get('/notifications/unread-count', options),
  markRead: (id) => api.patch(`/notifications/${id}/read`),
  markAllRead: () => api.patch('/notifications/read-all'),
}

// --- Örnek veri (yalnızca VITE_USE_MOCK=true iken) ---

const MOCK_SAMPLES = [
  ['appointment_requested', 'Zeynep Arslan size randevu talebi gönderdi.', 2],
  ['appointment_approved', 'Can Demir randevu talebinizi onayladı.', 3],
  ['new_message', 'Can Demir size yeni bir mesaj gönderdi.', 3],
  ['appointment_rejected', 'Zeynep Arslan randevu talebinizi reddetti.', 2],
  ['appointment_cancelled', 'Can Demir randevuyu iptal etti.', 3],
  ['appointment_completed', 'Zeynep Arslan randevuyu tamamladı.', 2],
]
const MOCK_ACTORS = { 2: 'Zeynep Arslan', 3: 'Can Demir' }
const MOCK_TOTAL = 24 // ikinci sayfayı ("Daha fazla göster") denemek için 20'den fazla
const MOCK_UNREAD = 5

// En yeni bildirim id'si en büyük olandır; her biri bir öncekinden 37 dakika eskidir.
function createMockNotifications(now = Date.now()) {
  return Array.from({ length: MOCK_TOTAL }, (_, index) => {
    const [type, message, actorId] = MOCK_SAMPLES[index % MOCK_SAMPLES.length]
    return {
      id: MOCK_TOTAL - index,
      type,
      message,
      actor: { id: actorId, full_name: MOCK_ACTORS[actorId] },
      appointment_id: 100 + (index % 4),
      is_read: index >= MOCK_UNREAD,
      created_at: new Date(now - index * 37 * 60 * 1000).toISOString().replace(/\.\d{3}Z$/, 'Z'),
    }
  })
}

let mockNotifications = createMockNotifications()

const delay = (ms = 300) => new Promise((resolve) => setTimeout(resolve, ms))
const copy = (value) => structuredClone(value)

function checkRange(limit, offset) {
  const validLimit = Number.isInteger(limit) && limit >= 1 && limit <= 50
  const validOffset = Number.isInteger(offset) && offset >= 0
  if (!validLimit || !validOffset) {
    throw new ApiError(422, [{ loc: ['query', validLimit ? 'offset' : 'limit'], msg: 'range' }], {
      hadToken: true,
    })
  }
}

const mockApi = {
  async listNotifications({ limit = PAGE_SIZE, offset = 0 } = {}) {
    await delay()
    checkRange(limit, offset)
    const items = mockNotifications.slice(offset, offset + limit)
    return {
      items: copy(items),
      limit,
      offset,
      has_more: mockNotifications.length > offset + limit,
    }
  },
  async getUnreadCount() {
    await delay(150)
    return { unread_count: mockNotifications.filter((item) => !item.is_read).length }
  },
  async markRead(id) {
    await delay()
    const item = mockNotifications.find((notification) => notification.id === id)
    if (!item) throw new ApiError(404, 'Bildirim bulunamadı', { hadToken: true })
    item.is_read = true
    return copy(item)
  },
  async markAllRead() {
    await delay()
    const unread = mockNotifications.filter((item) => !item.is_read)
    for (const item of unread) item.is_read = true
    return { updated: unread.length }
  },
}

const source = USE_MOCK ? mockApi : realApi

// Testler için: örnek veriyi başlangıç durumuna döndürür (gerçek modda etkisizdir).
export function resetMockNotifications(now) {
  mockNotifications = createMockNotifications(now)
}

// GET /notifications?limit&offset → { items, limit, offset, has_more }
export const listNotifications = (page, options) => source.listNotifications(page, options)

// GET /notifications/unread-count → { unread_count }
export const getUnreadCount = (options) => source.getUnreadCount(options)

// PATCH /notifications/{id}/read → güncel bildirim (zaten okunmuşsa da 200; başkasınınsa 404)
export const markRead = (id) => source.markRead(id)

// PATCH /notifications/read-all → { updated }
export const markAllRead = () => source.markAllRead()
