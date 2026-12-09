// UC-4 güvenlik işlemleri: "Şikâyet et" ve "Engelle" (sorumlu: Berat).
// Sözleşme: docs/api-contract.md §21 (engelleme) ve §22 (şikâyet), Mert (#43).
// Tasarım: Faz 2 notları §3 — randevu hangi durumda olursa olsun iki işlem de açıktır.
//
// Engellenecek / şikâyet edilecek kişi istemciden gönderilmez; sunucu randevunun karşı
// tarafını kendisi bulur. Bu yüzden iki işlem de randevu kimliğiyle çağrılır.

import { api, ApiError } from './api.js'
import { listAppointments } from './appointmentApi.js'
import { dayKey } from '../utils/dateTime.js'

const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true'

export const COMPLAINT_DESCRIPTION_MIN = 10
export const COMPLAINT_DESCRIPTION_MAX = 2000

// Sıra, formdaki seçeneklerin sırasıdır.
export const COMPLAINT_CATEGORIES = [
  { value: 'harassment', label: 'Hakaret / taciz' },
  { value: 'inappropriate_content', label: 'Uygunsuz içerik' },
  { value: 'no_show', label: 'Seansa gelmedi' },
  { value: 'spam', label: 'İstenmeyen mesaj (spam)' },
  { value: 'other', label: 'Diğer' },
]

export const complaintCategoryLabel = (value) =>
  COMPLAINT_CATEGORIES.find((category) => category.value === value)?.label ?? value

// Kullanıcıya verilen takip kodu, ör. "SK-2026-0003" (Faz 2 tasarımı, T12). Sunucu ayrı bir
// kod üretmediği için şikâyet kimliği ve Türkiye saatine göre oluşturulma yılından türetilir.
export function complaintCode(complaint) {
  const year = dayKey(complaint.created_at).slice(0, 4)
  return `SK-${year}-${String(complaint.id).padStart(4, '0')}`
}

// Randevudaki karşı taraf: { id, full_name }. id kullanıcı kimliğidir (GET /blocks ile aynı).
export const counterpart = (appointment) =>
  appointment.my_role === 'mentee' ? appointment.mentor : appointment.mentee

// Form doğrulaması; sunucu aynı kuralları yeniden uygular (§22). Hata yoksa boş nesne döner.
export function validateComplaint({ category, description }) {
  const errors = {}
  if (!COMPLAINT_CATEGORIES.some((item) => item.value === category)) {
    errors.category = 'Bir neden seç.'
  }
  const length = description.trim().length
  if (length < COMPLAINT_DESCRIPTION_MIN) {
    errors.description = `Açıklama en az ${COMPLAINT_DESCRIPTION_MIN} karakter olmalı.`
  } else if (length > COMPLAINT_DESCRIPTION_MAX) {
    errors.description = `Açıklama en fazla ${COMPLAINT_DESCRIPTION_MAX} karakter olabilir.`
  }
  return errors
}

const toComplaintBody = ({ category, description }) => ({
  category,
  description: description.trim(),
})

// --- Gerçek API ---

const realApi = {
  blockByAppointment: (appointmentId) => api.post('/blocks', { appointment_id: appointmentId }),
  listBlocks: (options) => api.get('/blocks', options),
  unblock: (userId) => api.delete(`/blocks/${encodeURIComponent(userId)}`),
  createComplaint: (appointmentId, data) =>
    api.post(
      `/appointments/${encodeURIComponent(appointmentId)}/complaints`,
      toComplaintBody(data),
    ),
  listComplaints: (options) => api.get('/complaints', options),
}

// --- Örnek veri (yalnızca VITE_USE_MOCK=true iken) ---
// Randevular appointmentApi'nin örnek verisinden, onun dışa açık fonksiyonuyla okunur.

const mockBlocks = []
const mockComplaints = []
let mockNextComplaintId = 1

const mockError = (status, detail) => new ApiError(status, detail, { hadToken: true })
const newestFirst = (a, b) => Date.parse(b.created_at) - Date.parse(a.created_at) || b.id - a.id

async function findMockAppointment(appointmentId) {
  const { items } = await listAppointments({ limit: 100 })
  const appointment = items.find((item) => item.id === Number(appointmentId))
  if (!appointment) throw mockError(404, 'Randevu bulunamadı.')
  return appointment
}

const userSummary = ({ id, full_name }) => ({ id, full_name })

const mockApi = {
  async blockByAppointment(appointmentId) {
    const other = counterpart(await findMockAppointment(appointmentId))
    if (mockBlocks.some((block) => block.user.id === other.id)) {
      throw mockError(409, 'Bu kullanıcı zaten engellenmiş.')
    }
    const block = { user: userSummary(other), created_at: new Date().toISOString() }
    mockBlocks.push(block)
    return structuredClone(block)
  },
  async listBlocks() {
    return { items: structuredClone([...mockBlocks].reverse()) }
  },
  async unblock(userId) {
    const index = mockBlocks.findIndex((block) => block.user.id === Number(userId))
    if (index === -1) throw mockError(404, 'Engelleme bulunamadı.')
    mockBlocks.splice(index, 1)
    return null
  },
  async createComplaint(appointmentId, data) {
    const appointment = await findMockAppointment(appointmentId)
    if (Object.keys(validateComplaint(data)).length > 0) {
      throw mockError(422, [{ loc: ['body', 'description'], msg: 'Geçersiz şikâyet.' }])
    }
    if (mockComplaints.some((item) => item.appointment_id === appointment.id)) {
      throw mockError(409, 'Bu randevu için zaten şikâyet oluşturdunuz.')
    }
    const complaint = {
      id: mockNextComplaintId++,
      appointment_id: appointment.id,
      reported_user: userSummary(counterpart(appointment)),
      ...toComplaintBody(data),
      status: 'open',
      created_at: new Date().toISOString(),
    }
    mockComplaints.push(complaint)
    return structuredClone(complaint)
  },
  async listComplaints() {
    return { items: structuredClone([...mockComplaints].sort(newestFirst)) }
  },
}

const source = USE_MOCK ? mockApi : realApi

// POST /blocks — randevunun karşı tarafını engeller → 201 { user, created_at }
export const blockByAppointment = (appointmentId) => source.blockByAppointment(appointmentId)

// GET /blocks — engellediğim kişiler, yeniden eskiye → { items: [{ user, created_at }] }
export const listBlocks = (options) => source.listBlocks(options)

// DELETE /blocks/{user_id} — engeli kaldırır → 204 (null)
export const unblock = (userId) => source.unblock(userId)

// POST /appointments/{id}/complaints — { category, description } → 201 şikâyet nesnesi
export const createComplaint = (appointmentId, data) => source.createComplaint(appointmentId, data)

// GET /complaints — açtığım şikâyetler, yeniden eskiye → { items: [şikâyet nesnesi] }
export const listComplaints = (options) => source.listComplaints(options)
