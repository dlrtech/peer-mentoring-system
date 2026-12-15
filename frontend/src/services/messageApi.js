// Randevu mesajları (Faz 5, sorumlu: Berat). Sözleşme: docs/api-contract.md §19.
// Kural (Faz 5 kararı): mesajlaşma yalnızca onaylanmış randevuda açık. Kapanmış randevuda
// (tamamlandı / iptal) eski mesajlar okunur, yenisi gönderilmez; bekleyen randevuda alan yok.
// Kuralların asıl yeri backend: gönderme izni allowed_actions içindeki "message" ile gelir.
//
// Örnek veri modu: frontend/.env içine VITE_USE_MOCK=true yazılırsa backend olmadan çalışır.

import { api, ApiError } from './api.js'

const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true'

export const MESSAGE_MAX_LENGTH = 2000
export const MESSAGE_PAGE_SIZE = 50
// Bir seferde okunacak en fazla sayfa (50 × 10 = 500 mesaj); kalanlar istenince yüklenir.
const MAX_PAGES = 10

// Gönderme düğmesi yalnız backend izin verdiyse görünür.
export const canSendMessage = (appointment) =>
  (appointment?.allowed_actions ?? []).includes('message')

// Mesajlar bölümü: gönderilebiliyorsa, randevu onaylıysa (ör. engelleme sonrası salt okunur)
// ya da onaydan sonra kapanmışsa (responded_at dolu) görünür. Bekleyen ve reddedilen
// randevuda hiç mesaj olmadığı için bölüm gösterilmez.
export function canViewMessages(appointment) {
  if (!appointment) return false
  if (canSendMessage(appointment) || appointment.status === 'approved') return true
  return (
    ['completed', 'cancelled'].includes(appointment.status) && Boolean(appointment.responded_at)
  )
}

export function readOnlyReason(appointment) {
  return appointment?.status === 'approved'
    ? 'Bu randevuda şu an yeni mesaj gönderemezsin; eski mesajları okuyabilirsin.'
    : 'Randevu kapandığı için yeni mesaj gönderilemez; eski mesajları okuyabilirsin.'
}

// Backend'in Türkçe detail metni varsa o gösterilir (403 engelleme gibi); 409 ve 404 için
// kullanıcıya ne yapacağını söyleyen sabit metin.
export function messageErrorMessage(error) {
  if (error?.status === 409) return 'Bu randevuda artık yeni mesaj gönderilemez.'
  if (error?.status === 404) return 'Randevu bulunamadı ya da bu randevunun tarafı değilsin.'
  if (typeof error?.detail === 'string' && error.detail.trim()) return error.detail
  return error?.message ?? 'Bir hata oluştu. Lütfen tekrar dene.'
}

// Boş ya da yalnız boşluk olan mesaj gönderilmez; uzunluk kırpıldıktan sonra sayılır.
export function messageProblem(text) {
  const body = text.trim()
  if (!body) return 'Göndermek için bir mesaj yaz.'
  if (body.length > MESSAGE_MAX_LENGTH)
    return `Mesaj en fazla ${MESSAGE_MAX_LENGTH} karakter olabilir.`
  return null
}

const messagesPath = (appointmentId) =>
  `/appointments/${encodeURIComponent(appointmentId)}/messages`

// --- Gerçek API ---

const realApi = {
  listMessages: (appointmentId, { limit = MESSAGE_PAGE_SIZE, offset = 0 } = {}, options) =>
    api.get(`${messagesPath(appointmentId)}?limit=${limit}&offset=${offset}`, options),
  sendMessage: (appointmentId, text) =>
    api.post(messagesPath(appointmentId), { body: text.trim() }),
}

// --- Örnek veri (yalnızca VITE_USE_MOCK=true iken) ---

const MOCK_ME = { id: 1, full_name: 'Ayşe Yılmaz' } // authApi.js'deki doğrulanmış örnek kullanıcı
const MOCK_CAN = { id: 103, full_name: 'Can Demir' }

function minutesAgo(minutes) {
  return new Date(Date.now() - minutes * 60 * 1000).toISOString()
}

// appointmentApi.js'deki onaylı örnek randevu (100, Can Demir) için başlangıç konuşması.
const mockMessages = {
  100: [
    {
      id: 1,
      appointment_id: 100,
      sender: MOCK_CAN,
      body: 'Merhaba Ayşe, görüntü işleme için hangi konulara bakmak istersin?',
      created_at: minutesAgo(90),
    },
    {
      id: 2,
      appointment_id: 100,
      sender: MOCK_ME,
      body: 'Merhaba! Filtreleme ve kenar bulma. Ödevdeki iki soruyu da yanımda getireceğim.',
      created_at: minutesAgo(75),
    },
  ],
}
let mockNextId = 3

const delay = (ms = 250) => new Promise((resolve) => setTimeout(resolve, ms))
const view = (message) => ({ ...message, is_mine: message.sender.id === MOCK_ME.id })

const mockApi = {
  async listMessages(appointmentId, { limit = MESSAGE_PAGE_SIZE, offset = 0 } = {}) {
    await delay()
    const all = mockMessages[appointmentId] ?? []
    return {
      items: all.slice(offset, offset + limit).map(view),
      limit,
      offset,
      has_more: offset + limit < all.length,
    }
  },
  async sendMessage(appointmentId, text) {
    await delay()
    const body = text.trim()
    if (!body || body.length > MESSAGE_MAX_LENGTH) {
      throw new ApiError(422, 'Mesaj 1-2000 karakter olmalıdır.', { hadToken: true })
    }
    const message = {
      id: mockNextId++,
      appointment_id: Number(appointmentId),
      sender: MOCK_ME,
      body,
      created_at: new Date().toISOString(),
    }
    mockMessages[appointmentId] = [...(mockMessages[appointmentId] ?? []), message]
    return view(message)
  },
}

const impl = USE_MOCK ? mockApi : realApi

// Tüm mesajları eskiden yeniye toplar (§19: created_at ASC).
// Mesajlar eskiden yeniye gelir; tek seferde en fazla MAX_PAGES sayfa okunur. Sınıra
// gelindiğinde hasMore true döner ve arayüz kalanları (en yenileri) "Daha fazla mesaj yükle"
// ile startOffset'ten devam ederek ister; böylece yeni mesajlar sessizce kaybolmaz.
export async function listAllMessages(appointmentId, options, startOffset = 0) {
  const items = []
  let hasMore = false
  for (let page = 0; page < MAX_PAGES; page += 1) {
    const data = await impl.listMessages(
      appointmentId,
      { limit: MESSAGE_PAGE_SIZE, offset: startOffset + page * MESSAGE_PAGE_SIZE },
      options,
    )
    items.push(...data.items)
    hasMore = Boolean(data.has_more)
    if (!hasMore) break
  }
  return { items, hasMore }
}

export const listMessages = (...args) => impl.listMessages(...args)
export const sendMessage = (...args) => impl.sendMessage(...args)
