// UC-4 randevu istekleri: boş saatler, talep oluşturma, randevularım, iptal (sorumlu: Berat).
// Sözleşme: docs/api-contract.md §18 (Yusuf). Tüm istekler ortak api.js katmanından geçer.
//
// Örnek veri modu: frontend/.env içine VITE_USE_MOCK=true yazılırsa backend olmadan çalışır.
// Örnek veriler sözleşmedeki alan adlarını ve #35'teki Türkçe hata metinlerini kullanır.

import { api, ApiError } from './api.js'

const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true'

export const REQUEST_NOTE_MAX_LENGTH = 500

const STATUS_LABELS = {
  pending: 'Onay Bekliyor',
  approved: 'Onaylandı',
  rejected: 'Reddedildi',
  cancelled: 'İptal Edildi',
  completed: 'Tamamlandı',
}

export const statusLabel = (status) => STATUS_LABELS[status] ?? status

// Ekranda gösterilecek işlemler. Kurallar backend'de; liste olduğu gibi kullanılır.
// "message" düğme değil, kartın mesaj bölümündeki gönderme iznidir (MessageThread).
export function visibleActions(appointment) {
  return appointment?.allowed_actions ?? []
}

// Kullanıcıya gösterilecek hata metni. api.js genel bir mesaj üretir (409 → "Bu kayıt zaten var.");
// randevu uç noktalarında ise backend'in Türkçe detail metni daha açıklayıcıdır
// ("Bu uygunluk aralığı dolu."), bu yüzden metin varsa o gösterilir. 422'de detail bir liste
// olduğundan genel mesaja düşülür. detail React metni olarak basılır, HTML olarak değil (XSS yok).
export function appointmentErrorMessage(error) {
  if (typeof error?.detail === 'string' && error.detail.trim()) return error.detail
  return error?.message ?? 'Bir hata oluştu. Lütfen tekrar dene.'
}

// Boş veya yalnızca boşluk olan not gönderilmez (alan isteğe bağlı).
function toRequestBody({ slotId, courseId, requestNote }) {
  const note = requestNote?.trim()
  return { slot_id: slotId, course_id: courseId, ...(note ? { request_note: note } : {}) }
}

// startsFrom / endsAfter: saat dilimli ISO tarih (toISOString → "Z"). URLSearchParams değeri
// kodlar; "+03:00" gönderilse bile "+" boşluğa dönmez (§18).
function listQuery({
  role = 'all',
  statuses = [],
  limit = 20,
  offset = 0,
  startsFrom = null,
  endsAfter = null,
} = {}) {
  const params = new URLSearchParams({ role, limit: String(limit), offset: String(offset) })
  if (statuses.length > 0) params.set('status', statuses.join(','))
  if (startsFrom) params.set('starts_from', startsFrom)
  if (endsAfter) params.set('ends_after', endsAfter)
  return params.toString()
}

// --- Gerçek API ---

const realApi = {
  getAvailableSlots: (mentorId, options) =>
    api.get(`/mentors/${encodeURIComponent(mentorId)}/available-slots`, options),
  createAppointment: (data) => api.post('/appointments', toRequestBody(data)),
  listAppointments: (filters, options) => api.get(`/appointments?${listQuery(filters)}`, options),
  cancelAppointment: (id) => api.patch(`/appointments/${encodeURIComponent(id)}/cancel`),
  getAppointment: (id, options) => api.get(`/appointments/${encodeURIComponent(id)}`, options),
}

// --- Örnek veri (yalnızca VITE_USE_MOCK=true iken) ---

const HOUR = 60 * 60 * 1000
const DAY = 24 * HOUR
const ISTANBUL_OFFSET_HOURS = 3 // Türkiye 2016'dan beri yaz saati uygulamıyor.

// Bugünden `days` gün sonra, Türkiye saatiyle `hour`:00 başlayan 1 saatlik slot.
function mockSlot(id, mentorId, days, hour) {
  const now = new Date()
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const start = today + days * DAY + (hour - ISTANBUL_OFFSET_HOURS) * HOUR
  return {
    id,
    mentorId,
    starts_at: new Date(start).toISOString(),
    ends_at: new Date(start + HOUR).toISOString(),
  }
}

// mentor_id değerleri mentorApi.js'deki örnek arama sonuçlarıyla aynıdır.
const mockMentors = {
  2: { user: { id: 102, full_name: 'Zeynep Arslan', mentor_id: 2 }, courseIds: [1, 3] },
  3: { user: { id: 103, full_name: 'Can Demir', mentor_id: 3 }, courseIds: [2, 5, 6] },
}

const mockCourseById = {
  1: { id: 1, code: 'BYM105', name: 'Matematik I' },
  2: { id: 2, code: 'BYM224', name: 'Veri Yapıları ve Algoritmalar' },
  3: { id: 3, code: 'BYM302', name: 'Algoritma Analizi' },
  5: { id: 5, code: 'BYM216', name: 'Nesne Yönelimli Programlama' },
  6: { id: 6, code: 'BYM222', name: 'Görüntü İşleme' },
}

const mockMe = { id: 1, full_name: 'Ayşe Yılmaz' } // authApi.js'deki doğrulanmış örnek kullanıcı

const mockSlots = [
  mockSlot(1, 2, 1, 10),
  mockSlot(2, 2, 1, 14),
  mockSlot(3, 2, 2, 10),
  mockSlot(4, 2, 4, 16),
  mockSlot(5, 3, 1, 14), // Zeynep'in 14:00 slotuyla aynı saat: çakışma (A4) denemesi için
  mockSlot(6, 3, 3, 9),
  mockSlot(7, 3, 3, 11),
  mockSlot(8, 3, 5, 13), // Aşağıdaki onaylı randevuya ait
]

const ACTIVE = ['pending', 'approved']
const BOOKED = [...ACTIVE, 'completed']

const mockAppointments = [makeMockAppointment(100, mockSlots[7], 6, null, 'approved')]
let mockNextAppointmentId = 101

function makeMockAppointment(id, slot, courseId, requestNote, status = 'pending') {
  const createdAt = new Date().toISOString()
  return {
    id,
    status,
    request_note: requestNote,
    slot: { id: slot.id, starts_at: slot.starts_at, ends_at: slot.ends_at },
    course: mockCourseById[courseId],
    mentor: mockMentors[slot.mentorId].user,
    mentee: mockMe,
    my_role: 'mentee',
    created_at: createdAt,
    updated_at: createdAt,
    responded_at: status === 'pending' ? null : createdAt,
    cancelled_at: null,
    cancelled_by_user_id: null,
    completed_at: null,
  }
}

const hasStarted = (slot) => Date.parse(slot.starts_at) <= Date.now()
const overlaps = (a, b) =>
  Date.parse(a.starts_at) < Date.parse(b.ends_at) && Date.parse(b.starts_at) < Date.parse(a.ends_at)
const isBooked = (slot) =>
  mockAppointments.some((item) => item.slot.id === slot.id && BOOKED.includes(item.status))

// Öğrenci gözünden izin verilen işlemler (backend'deki _rejection kurallarının öğrenci kısmı).
// Mesajlaşma yalnızca onaylı randevuda açık (Faz 5 kararı, §19).
function mockAllowedActions(appointment) {
  if (!ACTIVE.includes(appointment.status)) return []
  const canCancel = appointment.status === 'pending' || !hasStarted(appointment.slot)
  const actions = canCancel ? ['cancel'] : []
  return appointment.status === 'approved' ? [...actions, 'message'] : actions
}

const withActions = (appointment) => ({
  ...structuredClone(appointment),
  allowed_actions: mockAllowedActions(appointment),
})

// Talep kuralları sırayla denenir; ilk sağlanmayan kuralın hatası döner (backend ile aynı sıra).
function mockRequestProblem(slot, courseId, note) {
  const myActive = mockAppointments.filter((item) => ACTIVE.includes(item.status))
  const checks = [
    [note && note.length > REQUEST_NOTE_MAX_LENGTH, 422, 'Not en fazla 500 karakter olabilir.'],
    [!slot, 404, 'Uygunluk aralığı bulunamadı.'],
    [slot && hasStarted(slot), 409, 'Başlangıç saati geçmiş bir aralığa randevu talep edilemez.'],
    [
      slot && !mockMentors[slot.mentorId].courseIds.includes(courseId),
      409,
      'Seçilen ders bu mentörün dersleri arasında değil.',
    ],
    [slot && isBooked(slot), 409, 'Bu uygunluk aralığı dolu.'],
    [
      slot && myActive.some((item) => overlaps(item.slot, slot)),
      409,
      'Bu saatte başka bir aktif randevunuz var.',
    ],
  ]
  const failed = checks.find(([condition]) => condition)
  return failed ? new ApiError(failed[1], failed[2], { hadToken: true }) : null
}

const delay = (ms = 300) => new Promise((resolve) => setTimeout(resolve, ms))

const mockApi = {
  async getAvailableSlots(mentorId) {
    await delay()
    if (!mockMentors[mentorId]) throw new ApiError(404, 'Mentör bulunamadı.', { hadToken: true })
    return mockSlots
      .filter((slot) => slot.mentorId === Number(mentorId) && !hasStarted(slot) && !isBooked(slot))
      .map(({ id, starts_at, ends_at }) => ({ id, starts_at, ends_at }))
  },
  async createAppointment(data) {
    await delay()
    const { slot_id, course_id, request_note = null } = toRequestBody(data)
    const slot = mockSlots.find((item) => item.id === slot_id)
    const problem = mockRequestProblem(slot, course_id, request_note)
    if (problem) throw problem
    const appointment = makeMockAppointment(mockNextAppointmentId++, slot, course_id, request_note)
    mockAppointments.push(appointment)
    return withActions(appointment)
  },
  async listAppointments(filters = {}) {
    await delay()
    const { statuses = [], limit = 20, offset = 0, startsFrom = null, endsAfter = null } = filters
    const items = mockAppointments
      .filter((item) => statuses.length === 0 || statuses.includes(item.status))
      .filter((item) => !startsFrom || Date.parse(item.slot.starts_at) >= Date.parse(startsFrom))
      .filter((item) => !endsAfter || Date.parse(item.slot.ends_at) > Date.parse(endsAfter))
      .sort((a, b) => Date.parse(a.slot.starts_at) - Date.parse(b.slot.starts_at) || a.id - b.id)
    return {
      items: items.slice(offset, offset + limit).map(withActions),
      limit,
      offset,
      has_more: offset + limit < items.length,
    }
  },
  async getAppointment(id) {
    await delay()
    const appointment = mockAppointments.find((item) => item.id === Number(id))
    if (!appointment) throw new ApiError(404, 'Randevu bulunamadı.', { hadToken: true })
    return withActions(appointment)
  },
  async cancelAppointment(id) {
    await delay()
    const appointment = mockAppointments.find((item) => item.id === Number(id))
    if (!appointment) throw new ApiError(404, 'Randevu bulunamadı.', { hadToken: true })
    if (!mockAllowedActions(appointment).includes('cancel')) {
      throw new ApiError(409, 'Randevu bu işlem için uygun durumda değil.', { hadToken: true })
    }
    const now = new Date().toISOString()
    Object.assign(appointment, {
      status: 'cancelled',
      cancelled_at: now,
      cancelled_by_user_id: mockMe.id,
      updated_at: now,
    })
    return withActions(appointment)
  },
}

const source = USE_MOCK ? mockApi : realApi

export const isMockMode = USE_MOCK

// GET /mentors/{mentor_id}/available-slots — mentor_id: aramadaki mentör profili kimliği.
// Dönüş: [{ id, starts_at, ends_at }], starts_at'e göre artan.
export const getAvailableSlots = (mentorId, options) => source.getAvailableSlots(mentorId, options)

// POST /appointments — { slotId, courseId, requestNote? } → 201 randevu nesnesi (pending)
export const createAppointment = (data) => source.createAppointment(data)

// GET /appointments — { role?, statuses?, limit?, offset? } → { items, limit, offset, has_more }
export const listAppointments = (filters, options) => source.listAppointments(filters, options)

// PATCH /appointments/{id}/cancel → 200 güncel randevu nesnesi
export const cancelAppointment = (id) => source.cancelAppointment(id)

// GET /appointments/{id} → randevu nesnesi (my_role dahil); taraf değilse veya yoksa 404
export const getAppointment = (id, options) => source.getAppointment(id, options)
