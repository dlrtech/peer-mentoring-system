// Mentör tarafı randevu istekleri (sorumlu: Miraç).
// - Uygunluk saatleri: docs/api-contract.md §20 (GET/POST /availability-slots, deactivate)
// - Gelen talepler: §18 (GET /appointments?role=mentor, approve / reject / cancel / complete)
// Tüm istekler Berat'ın ortak api.js katmanından geçer.
//
// Örnek veri modu (VITE_USE_MOCK=true): backend olmadan ekranı denemek için sözleşmedeki
// kurallar (çakışma, geçmiş saat, durum geçişleri, allowed_actions) bellekte uygulanır.

import { api, ApiError } from './api.js'

const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true'

export const PAGE_SIZE = 20
export const ACTIONS = ['approve', 'reject', 'cancel', 'complete']

// Filtreler: ekrandaki sekme → API'deki status listesi
export const REQUEST_FILTERS = {
  pending: { label: 'Onay bekleyen', statuses: ['pending'] },
  approved: { label: 'Onaylanan', statuses: ['approved'] },
  past: { label: 'Geçmiş', statuses: ['completed', 'rejected', 'cancelled'] },
}

// Backend randevu ve takvim hatalarında Türkçe ve açıklayıcı bir `detail` metni döner
// ("Bu saat aralığı başka bir uygunluk aralığıyla çakışıyor."); varsa o gösterilir.
// FastAPI'nin alan doğrulama listesi (422) ise api.js'in genel mesajına bırakılır.
export function detailMessage(error) {
  const detail = error?.detail
  return typeof detail === 'string' && detail.trim() ? detail : error.message
}

// --- Gerçek API ---

const realApi = {
  listSlots: () => api.get('/availability-slots'),
  createSlot: ({ starts_at, ends_at }) => api.post('/availability-slots', { starts_at, ends_at }),
  deactivateSlot: (id) => api.patch(`/availability-slots/${id}/deactivate`),
  listRequests: ({ statuses, limit = PAGE_SIZE, offset = 0 }, options) =>
    api.get(
      `/appointments?role=mentor&status=${statuses.join(',')}&limit=${limit}&offset=${offset}`,
      options,
    ),
  act: (id, action) => api.patch(`/appointments/${id}/${action}`),
}

// --- Örnek veri (yalnızca VITE_USE_MOCK=true iken) ---

const HOUR = 60 * 60 * 1000
const MOCK_MENTOR = { id: 1, full_name: 'Ayşe Yılmaz', mentor_id: 1 }
const MOCK_COURSE = { id: 1, code: 'BYM105', name: 'Matematik I' }

const delay = (ms = 300) => new Promise((resolve) => setTimeout(resolve, ms))
const copy = (value) => structuredClone(value)
const iso = (ms) => new Date(ms).toISOString().replace(/\.\d{3}Z$/, 'Z')
const mockError = (status, detail) => new ApiError(status, detail, { hadToken: true })

let mockSlots = []
let mockAppointments = []
let mockNextId = 1

// Saat başına yuvarlanmış, şimdiden `hours` saat sonrası.
function hourFromNow(hours, now) {
  return Math.floor(now / HOUR) * HOUR + hours * HOUR
}

function addMockSlot(startMs, now) {
  const slot = {
    id: mockNextId++,
    mentor_user_id: MOCK_MENTOR.id,
    starts_at: iso(startMs),
    ends_at: iso(startMs + HOUR),
    is_active: true,
    created_at: iso(now),
    updated_at: iso(now),
  }
  mockSlots.push(slot)
  return slot
}

function addMockAppointment(slot, mentee, status, note, now) {
  mockAppointments.push({
    id: mockNextId++,
    status,
    request_note: note,
    slot: { id: slot.id, starts_at: slot.starts_at, ends_at: slot.ends_at },
    course: MOCK_COURSE,
    mentor: MOCK_MENTOR,
    mentee,
    my_role: 'mentor',
    created_at: iso(now - HOUR),
    updated_at: iso(now - HOUR),
    responded_at: null,
    cancelled_at: null,
    cancelled_by_user_id: null,
    completed_at: null,
  })
}

// Testler için: örnek veriyi başlangıç durumuna döndürür.
export function resetMockMentorAppointments(now = Date.now()) {
  mockSlots = []
  mockAppointments = []
  mockNextId = 1
  const deniz = { id: 2, full_name: 'Deniz Kaya' }
  const can = { id: 3, full_name: 'Can Demir' }
  addMockSlot(hourFromNow(30, now), now)
  addMockAppointment(
    addMockSlot(hourFromNow(26, now), now),
    deniz,
    'pending',
    'Limit konusunda takıldım.',
    now,
  )
  addMockAppointment(addMockSlot(hourFromNow(50, now), now), can, 'pending', null, now)
  addMockAppointment(
    addMockSlot(hourFromNow(74, now), now),
    can,
    'approved',
    'Türev çalışalım.',
    now,
  )
  addMockAppointment(addMockSlot(hourFromNow(-5, now), now), deniz, 'approved', null, now)
}

resetMockMentorAppointments()

// Mentörün o anda yapabileceği işlemler (sözleşme §18'deki tablo).
function mockAllowedActions(appointment, now = Date.now()) {
  const starts = Date.parse(appointment.slot.starts_at)
  const ends = Date.parse(appointment.slot.ends_at)
  if (appointment.status === 'pending') return now < starts ? ['approve', 'reject'] : ['reject']
  if (appointment.status !== 'approved') return []
  // Mesajlaşma yalnızca onaylı randevuda açık (Faz 5, §19).
  if (now < starts) return ['cancel', 'message']
  return now >= ends ? ['complete', 'message'] : ['message']
}

const withActions = (appointment) => ({
  ...copy(appointment),
  allowed_actions: mockAllowedActions(appointment),
})

const NEXT_STATUS = {
  approve: 'approved',
  reject: 'rejected',
  cancel: 'cancelled',
  complete: 'completed',
}

const overlaps = (a, b) =>
  Date.parse(a.starts_at) < Date.parse(b.ends_at) && Date.parse(b.starts_at) < Date.parse(a.ends_at)

function checkNewSlot({ starts_at, ends_at }) {
  if (!(Date.parse(ends_at) > Date.parse(starts_at))) {
    throw mockError(422, 'Bitiş zamanı başlangıç zamanından sonra olmalıdır.')
  }
  if (Date.parse(starts_at) <= Date.now()) {
    throw mockError(422, 'Başlangıç zamanı gelecekte olmalıdır.')
  }
  const active = mockSlots.filter((slot) => slot.is_active)
  if (active.some((slot) => overlaps(slot, { starts_at, ends_at }))) {
    throw mockError(409, 'Bu saat aralığı başka bir uygunluk aralığıyla çakışıyor.')
  }
}

const mockApi = {
  async listSlots() {
    await delay()
    const active = mockSlots.filter((slot) => slot.is_active)
    return copy(active.sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at)))
  },
  async createSlot({ starts_at, ends_at }) {
    await delay()
    checkNewSlot({ starts_at, ends_at })
    const slot = addMockSlot(Date.parse(starts_at), Date.now())
    slot.ends_at = iso(Date.parse(ends_at))
    return copy(slot)
  },
  async deactivateSlot(id) {
    await delay()
    const slot = mockSlots.find((item) => item.id === id)
    if (!slot) throw mockError(404, 'Uygunluk aralığı bulunamadı.')
    const busy = mockAppointments.some(
      (item) => item.slot.id === id && ['pending', 'approved'].includes(item.status),
    )
    if (busy) {
      throw mockError(
        409,
        'Bekleyen veya onaylanmış randevusu bulunan uygunluk aralığı pasifleştirilemez.',
      )
    }
    slot.is_active = false
    return copy(slot)
  },
  async listRequests({ statuses, limit = PAGE_SIZE, offset = 0 }) {
    await delay()
    const matching = mockAppointments
      .filter((item) => statuses.includes(item.status))
      .sort((a, b) => Date.parse(a.slot.starts_at) - Date.parse(b.slot.starts_at))
    return {
      items: matching.slice(offset, offset + limit).map(withActions),
      limit,
      offset,
      has_more: matching.length > offset + limit,
    }
  },
  async act(id, action) {
    await delay()
    const appointment = mockAppointments.find((item) => item.id === id)
    if (!appointment) throw mockError(404, 'Randevu bulunamadı.')
    if (!mockAllowedActions(appointment).includes(action)) {
      throw mockError(409, 'Randevu bu işlem için uygun durumda değil.')
    }
    appointment.status = NEXT_STATUS[action]
    appointment.updated_at = iso(Date.now())
    return withActions(appointment)
  },
}

const source = USE_MOCK ? mockApi : realApi

// GET /availability-slots → aktif uygunluk aralıkları (profil yoksa 404)
export const listSlots = () => source.listSlots()

// POST /availability-slots { starts_at, ends_at } → 201 yeni aralık
export const createSlot = (slot) => source.createSlot(slot)

// PATCH /availability-slots/{id}/deactivate → pasifleştirilmiş aralık
export const deactivateSlot = (id) => source.deactivateSlot(id)

// GET /appointments?role=mentor&status=...&limit&offset → { items, limit, offset, has_more }
export const listRequests = (query, options) => source.listRequests(query, options)

// PATCH /appointments/{id}/{approve|reject|cancel|complete} → güncel randevu
export function actOnRequest(id, action) {
  if (!ACTIONS.includes(action)) throw new Error(`Bilinmeyen randevu işlemi: ${action}`)
  return source.act(id, action)
}
