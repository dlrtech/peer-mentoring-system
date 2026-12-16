// Admin denetimi istekleri (Faz 5, UC-7, sorumlu: Miraç). Sözleşme: docs/api-contract.md §24 (Mert).
// Tüm uçlar giriş, doğrulanmış e-posta ve is_admin ister; değilse 401 / 403 döner.
// is_admin /auth/me yanıtında yoktur, bu yüzden yetki ancak ilk istekte anlaşılır.
//
// Örnek veri modu (VITE_USE_MOCK=true): backend olmadan ekranı denemek için sözleşmedeki
// kurallar (durum filtresi, eskiden yeniye sıra, sayfalama, kesin karar, 404/409/422) bellekte uygulanır.

import { api, ApiError } from './api.js'

const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true'

export const COMPLAINT_PAGE_SIZE = 20
export const MESSAGE_PAGE_SIZE = 100
export const DECISION_REASON_MIN = 10
export const DECISION_REASON_MAX = 2000

// Sekme sırası ve etiketleri. "resolved" = şikâyet haklı bulundu, "dismissed" = reddedildi (§24).
export const COMPLAINT_STATUSES = [
  { value: 'open', tab: 'Açık', label: 'Açık' },
  { value: 'resolved', tab: 'Haklı bulunan', label: 'Haklı bulundu' },
  { value: 'dismissed', tab: 'Reddedilen', label: 'Reddedildi' },
]

export const complaintStatusLabel = (value) =>
  COMPLAINT_STATUSES.find((item) => item.value === value)?.label ?? value

// Karar formundaki seçenekler; açıklama admin'e kararın sonucunu hatırlatır.
export const DECISION_OPTIONS = [
  { value: 'resolved', label: 'Haklı bul', hint: 'Şikâyet doğrulandı.' },
  { value: 'dismissed', label: 'Reddet', hint: 'Şikâyeti destekleyen bir kanıt yok.' },
]

// Form doğrulaması; sunucu aynı kuralları yeniden uygular (§24). Hata yoksa boş nesne döner.
export function validateDecision({ status, reason }) {
  const errors = {}
  if (!DECISION_OPTIONS.some((option) => option.value === status)) {
    errors.status = 'Bir karar seç.'
  }
  const length = reason.trim().length
  if (length < DECISION_REASON_MIN) {
    errors.reason = `Gerekçe en az ${DECISION_REASON_MIN} karakter olmalı.`
  } else if (length > DECISION_REASON_MAX) {
    errors.reason = `Gerekçe en fazla ${DECISION_REASON_MAX} karakter olabilir.`
  }
  return errors
}

// Backend admin hatalarında Türkçe bir detail döner ("Bu işlem için yönetici yetkisi gerekir.",
// "Bu şikâyet için zaten karar verilmiş."). api.js'in genel 403 metni e-posta doğrulamasından
// söz ettiği için burada önce detail gösterilir; 422 alan listesi genel mesaja bırakılır.
export function adminErrorMessage(error) {
  const detail = error?.detail
  if (typeof detail === 'string' && detail.trim()) return detail
  return error?.message ?? 'Bir hata oluştu. Lütfen tekrar dene.'
}

// --- Gerçek API ---

const complaintPath = (id) => `/admin/complaints/${encodeURIComponent(id)}`

const realApi = {
  listComplaints: ({ status = 'open', limit = COMPLAINT_PAGE_SIZE, offset = 0 } = {}, options) =>
    api.get(`/admin/complaints?status=${status}&limit=${limit}&offset=${offset}`, options),
  listComplaintMessages: (id, { limit = MESSAGE_PAGE_SIZE, offset = 0 } = {}, options) =>
    api.get(`${complaintPath(id)}/messages?limit=${limit}&offset=${offset}`, options),
  decideComplaint: (id, { status, reason }) =>
    api.post(`${complaintPath(id)}/decision`, { status, reason: reason.trim() }),
  getStats: (options) => api.get('/admin/stats', options),
}

// --- Örnek veri (yalnızca VITE_USE_MOCK=true iken) ---

const MOCK_ADMIN = { id: 90, full_name: 'Selin Aydın' }
const ZEYNEP = { id: 2, full_name: 'Zeynep Arslan' }
const CAN = { id: 3, full_name: 'Can Demir' }
const ELIF = { id: 4, full_name: 'Elif Şahin' }
const DENIZ = { id: 5, full_name: 'Deniz Kaya' }

const DAY = 24 * 60 * 60 * 1000
const isoAgo = (now, ms) => new Date(now - ms).toISOString().replace(/\.\d{3}Z$/, 'Z')

function createMockComplaints(now) {
  const complaint = (id, appointmentId, reporter, reported, category, description, daysAgo) => ({
    id,
    appointment_id: appointmentId,
    reporter,
    reported_user: reported,
    category,
    description,
    status: 'open',
    created_at: isoAgo(now, daysAgo * DAY),
    decision: null,
  })
  const decided = (item, status, reason, daysAgo) => ({
    ...item,
    status,
    decision: { decided_by: MOCK_ADMIN, reason, decided_at: isoAgo(now, daysAgo * DAY) },
  })
  return [
    decided(
      complaint(1, 101, ELIF, CAN, 'no_show', 'Randevu saatinde gelmedi, mesajıma da dönmedi.', 9),
      'dismissed',
      'Mesaj kayıtlarında Can randevunun ertelenmesini önceden istemiş; gelmeme kanıtlanamadı.',
      8,
    ),
    decided(
      complaint(2, 102, DENIZ, ZEYNEP, 'spam', 'Ders dışı reklam linkleri gönderip duruyor.', 6),
      'resolved',
      'Mesaj kayıtlarında üç ayrı reklam bağlantısı var; şikâyet doğrulandı.',
      5,
    ),
    complaint(
      3,
      103,
      ZEYNEP,
      CAN,
      'harassment',
      'Seans sırasında ve sonrasında mesajlarda bana kaba sözler kullandı.',
      3,
    ),
    complaint(
      4,
      104,
      CAN,
      DENIZ,
      'inappropriate_content',
      'Mesajda uygunsuz bir görsel linki paylaştı.',
      2,
    ),
    complaint(5, 105, ELIF, DENIZ, 'other', 'Randevuyu son anda iptal edip ücret istedi.', 1),
  ]
}

function createMockMessages(now) {
  const message = (id, sender, body, hoursAgo) => ({
    id,
    sender,
    body,
    created_at: isoAgo(now, hoursAgo * 60 * 60 * 1000),
  })
  return {
    101: [message(1, CAN, 'Merhaba Elif, yarınki dersi cuma gününe alabilir miyiz?', 230)],
    102: [
      message(2, ZEYNEP, 'Selam! Bu siteye bir bak: reklam.example', 150),
      message(3, DENIZ, 'Ders için yazmıştım, bu ne?', 149),
    ],
    103: [
      message(4, ZEYNEP, 'Merhaba, türev konusunu tekrar anlatabilir misin?', 80),
      message(5, CAN, 'Bunu hâlâ anlamadıysan benim yapacak bir şeyim yok.', 79),
      message(6, ZEYNEP, 'Lütfen daha nazik olur musun?\nSadece bir örnek istedim.', 78),
    ],
    104: [],
    105: [message(7, DENIZ, 'Son anda iptal ettim, kusura bakma.', 30)],
  }
}

// Örnek veri ilk kullanımda oluşturulur. Modül yüklenirken çağrı yapılmadığı için gerçek modda
// derleme bu bölümü pakete almaz (Mert, #73 incelemesi, not 4).
const createMockData = (now) => ({
  complaints: createMockComplaints(now),
  messages: createMockMessages(now),
})
let mockData = null

function mockStore() {
  mockData ??= createMockData(Date.now())
  return mockData
}

const delay = (ms = 250) => new Promise((resolve) => setTimeout(resolve, ms))
const copy = (value) => structuredClone(value)
const mockError = (status, detail) => new ApiError(status, detail, { hadToken: true })

function findMockComplaint(id) {
  const complaint = mockStore().complaints.find((item) => item.id === Number(id))
  if (!complaint) throw mockError(404, 'Şikâyet bulunamadı.')
  return complaint
}

const page = (items, limit, offset) => ({
  items: copy(items.slice(offset, offset + limit)),
  limit,
  offset,
  has_more: items.length > offset + limit,
})

function countBy(items, statuses) {
  const counts = Object.fromEntries(statuses.map((status) => [status, 0]))
  for (const item of items) counts[item.status] += 1
  return counts
}

const mockApi = {
  async listComplaints({ status = 'open', limit = COMPLAINT_PAGE_SIZE, offset = 0 } = {}) {
    await delay()
    const { complaints } = mockStore()
    const matching = complaints
      .filter((item) => item.status === status)
      .sort((a, b) => Date.parse(a.created_at) - Date.parse(b.created_at) || a.id - b.id)
    return page(matching, limit, offset)
  },
  async listComplaintMessages(id, { limit = MESSAGE_PAGE_SIZE, offset = 0 } = {}) {
    await delay()
    const complaint = findMockComplaint(id)
    return page(mockStore().messages[complaint.appointment_id] ?? [], limit, offset)
  },
  async decideComplaint(id, data) {
    await delay()
    const complaint = findMockComplaint(id)
    if (Object.keys(validateDecision(data)).length > 0) {
      throw mockError(422, [{ loc: ['body', 'reason'], msg: 'Geçersiz karar.' }])
    }
    if (complaint.status !== 'open') throw mockError(409, 'Bu şikâyet için zaten karar verilmiş.')
    complaint.status = data.status
    complaint.decision = {
      decided_by: MOCK_ADMIN,
      reason: data.reason.trim(),
      decided_at: new Date().toISOString(),
    }
    return copy(complaint)
  },
  async getStats() {
    await delay(150)
    return {
      users: { total: 6, verified: 5, mentors: 2 },
      appointments: { pending: 1, approved: 2, rejected: 1, cancelled: 1, completed: 3 },
      complaints: countBy(mockStore().complaints, ['open', 'resolved', 'dismissed']),
    }
  },
}

const impl = USE_MOCK ? mockApi : realApi

// Testler için: örnek veriyi başlangıç durumuna döndürür (gerçek modda etkisizdir).
export function resetMockAdmin(now = Date.now()) {
  mockData = createMockData(now)
}

// GET /admin/complaints?status&limit&offset → { items, limit, offset, has_more } (eskiden yeniye)
export const listComplaints = (query, options) => impl.listComplaints(query, options)

// GET /admin/complaints/{id}/messages?limit&offset → randevunun mesajları, eskiden yeniye
export const listComplaintMessages = (id, query, options) =>
  impl.listComplaintMessages(id, query, options)

// POST /admin/complaints/{id}/decision { status, reason } → güncel şikâyet (karar kesindir)
export const decideComplaint = (id, data) => impl.decideComplaint(id, data)

// GET /admin/stats → { users, appointments, complaints }
export const getAdminStats = (options) => impl.getStats(options)
