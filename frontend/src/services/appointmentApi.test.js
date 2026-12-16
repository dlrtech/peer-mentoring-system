// appointmentApi.js testleri (sorumlu: Berat).
// 1) Gerçek API: istekler sözleşmedeki adres, yöntem ve gövdeyle mi gidiyor? (sahte fetch)
// 2) Örnek veri modu: ekranlar backend olmadan denenirken kurallar sözleşmeyle uyumlu mu?

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from './api.js'
import {
  appointmentErrorMessage,
  cancelAppointment,
  createAppointment,
  createReview,
  getAppointment,
  getAvailableSlots,
  listAppointments,
  statusLabel,
  visibleActions,
} from './appointmentApi.js'

const API_URL = 'http://api.test' // vite.config.js → test.env.VITE_API_URL

function mockFetch(status, body) {
  const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify(body), { status }))
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

const sentRequest = (fetchMock) => {
  const [url, options] = fetchMock.mock.calls[0]
  return { url, method: options.method, body: options.body && JSON.parse(options.body) }
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('gerçek API istekleri', () => {
  it('tek randevuyu kimliğiyle ister (bildirimden mesaja geçiş için)', async () => {
    const fetchMock = mockFetch(200, { id: 15, my_role: 'mentee' })
    await getAppointment(15)
    expect(sentRequest(fetchMock)).toMatchObject({
      url: `${API_URL}/appointments/15`,
      method: 'GET',
    })
  })

  it('boş saatleri mentör profili kimliğiyle ister', async () => {
    const fetchMock = mockFetch(200, [])
    await getAvailableSlots(7)
    expect(sentRequest(fetchMock)).toMatchObject({
      url: `${API_URL}/mentors/7/available-slots`,
      method: 'GET',
    })
  })

  it('talebi sözleşmedeki alan adlarıyla gönderir, notu kırpar', async () => {
    const fetchMock = mockFetch(201, { id: 1 })
    await createAppointment({ slotId: 3, courseId: 5, requestNote: '  Türev  ' })
    expect(sentRequest(fetchMock)).toEqual({
      url: `${API_URL}/appointments`,
      method: 'POST',
      body: { slot_id: 3, course_id: 5, request_note: 'Türev' },
    })
  })

  it('boş notu hiç göndermez', async () => {
    const fetchMock = mockFetch(201, { id: 1 })
    await createAppointment({ slotId: 3, courseId: 5, requestNote: '   ' })
    expect(sentRequest(fetchMock).body).toEqual({ slot_id: 3, course_id: 5 })
  })

  it('randevu listesini varsayılan parametrelerle ister', async () => {
    const fetchMock = mockFetch(200, { items: [] })
    await listAppointments()
    expect(sentRequest(fetchMock).url).toBe(`${API_URL}/appointments?role=all&limit=20&offset=0`)
  })

  it('durum filtresini virgülle ayırarak gönderir', async () => {
    const fetchMock = mockFetch(200, { items: [] })
    await listAppointments({ role: 'mentee', statuses: ['pending', 'approved'], offset: 20 })
    expect(sentRequest(fetchMock).url).toBe(
      `${API_URL}/appointments?role=mentee&limit=20&offset=20&status=pending%2Capproved`,
    )
  })

  it('tarih filtrelerini starts_from / ends_after olarak, + işaretini kodlayarak gönderir', async () => {
    const fetchMock = mockFetch(200, { items: [] })
    await listAppointments({
      statuses: ['pending'],
      startsFrom: '2026-12-13T20:00:00+03:00',
      endsAfter: '2026-12-13T17:00:00.000Z',
    })
    expect(sentRequest(fetchMock).url).toBe(
      `${API_URL}/appointments?role=all&limit=20&offset=0&status=pending` +
        '&starts_from=2026-12-13T20%3A00%3A00%2B03%3A00&ends_after=2026-12-13T17%3A00%3A00.000Z',
    )
  })

  it('iptali PATCH ile gönderir', async () => {
    const fetchMock = mockFetch(200, { id: 15, status: 'cancelled' })
    await cancelAppointment(15)
    expect(sentRequest(fetchMock)).toMatchObject({
      url: `${API_URL}/appointments/15/cancel`,
      method: 'PATCH',
    })
  })

  it('backend hatasını Türkçe detail metniyle iletir', async () => {
    mockFetch(409, { detail: 'Bu uygunluk aralığı dolu.' })
    await expect(createAppointment({ slotId: 3, courseId: 5 })).rejects.toMatchObject({
      status: 409,
      detail: 'Bu uygunluk aralığı dolu.',
    })
  })
})

describe('ekran yardımcıları', () => {
  it('durumları Türkçe etiketlere çevirir', () => {
    expect(statusLabel('pending')).toBe('Onay Bekliyor')
    expect(statusLabel('approved')).toBe('Onaylandı')
    expect(statusLabel('rejected')).toBe('Reddedildi')
    expect(statusLabel('cancelled')).toBe('İptal Edildi')
    expect(statusLabel('completed')).toBe('Tamamlandı')
    expect(statusLabel('bilinmeyen')).toBe('bilinmeyen')
  })

  it('hata metni: backend metni varsa onu, yoksa genel mesajı gösterir', () => {
    const conflict = new ApiError(409, 'Bu uygunluk aralığı dolu.')
    expect(appointmentErrorMessage(conflict)).toBe('Bu uygunluk aralığı dolu.')

    const validation = new ApiError(422, [{ loc: ['body', 'slot_id'], msg: 'invalid' }])
    expect(appointmentErrorMessage(validation)).toBe(validation.message)

    const network = new ApiError(0, null)
    expect(appointmentErrorMessage(network)).toBe(network.message)

    expect(appointmentErrorMessage(new ApiError(409, '   '))).toBe(conflict.message)
    expect(appointmentErrorMessage(undefined)).toBe('Bir hata oluştu. Lütfen tekrar dene.')
  })

  it("backend'in işlem listesini olduğu gibi kullanır", () => {
    expect(visibleActions({ allowed_actions: ['cancel', 'message'] })).toEqual([
      'cancel',
      'message',
    ])
    expect(visibleActions({ allowed_actions: [] })).toEqual([])
    expect(visibleActions(undefined)).toEqual([])
  })
})

describe('değerlendirme isteği (Faz 5)', () => {
  it('puanı ve kırpılmış yorumu randevunun alt adresine gönderir', async () => {
    const fetchMock = mockFetch(201, { id: 1 })
    await createReview(12, { rating: 5, comment: '  Çok faydalıydı.  ' })
    expect(sentRequest(fetchMock)).toEqual({
      url: `${API_URL}/appointments/12/reviews`,
      method: 'POST',
      body: { rating: 5, comment: 'Çok faydalıydı.' },
    })
  })

  it('boş ya da yalnızca boşluk olan yorumu null gönderir (API boş metne 422 verir)', async () => {
    const fetchMock = mockFetch(201, { id: 1 })
    await createReview(12, { rating: 3, comment: '   ' })
    expect(sentRequest(fetchMock).body).toEqual({ rating: 3, comment: null })
  })
})

// --- Örnek veri modu ---
// USE_MOCK modül yüklenirken okunur; bu yüzden ortam değişkeni değiştirilip modül yeniden yüklenir.
// Saat sabitlenir: örnek slotlar "bugünden N gün sonra" diye üretildiği için sonuçlar her gün aynı olur.

const NOW = new Date('2027-01-04T09:00:00Z') // Pazartesi, Türkiye saatiyle 12:00

async function loadMockApi() {
  vi.stubEnv('VITE_USE_MOCK', 'true')
  vi.resetModules()
  return import('./appointmentApi.js')
}

// Örnek veri 300 ms bekler; sahte saat ilerletilir. Hata da sonuç olarak döner.
async function run(promise) {
  const settled = promise.then(
    (value) => ({ value }),
    (error) => ({ error }),
  )
  await vi.advanceTimersByTimeAsync(400)
  return settled
}

describe('örnek veri modu', () => {
  let mock

  beforeEach(async () => {
    vi.useFakeTimers({ now: NOW })
    mock = await loadMockApi()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllEnvs()
  })

  it('mentörün boş saatlerini sırayla listeler, dolu slotu göstermez', async () => {
    const { value } = await run(mock.getAvailableSlots(3))
    expect(value.map((slot) => slot.id)).toEqual([5, 6, 7]) // 8 onaylı randevuya ait
    expect(Object.keys(value[0])).toEqual(['id', 'starts_at', 'ends_at'])
    expect(value[0].starts_at).toBe('2027-01-05T11:00:00.000Z') // yarın 14:00 TR
  })

  it('bilinmeyen mentör için 404 döner', async () => {
    const { error } = await run(mock.getAvailableSlots(99))
    expect(error).toMatchObject({ status: 404, detail: 'Mentör bulunamadı.' })
  })

  it('talep oluşturur: pending, öğrenci rolü, iptal edilebilir; slot listeden düşer', async () => {
    const { value } = await run(
      mock.createAppointment({ slotId: 1, courseId: 1, requestNote: 'Türev' }),
    )
    expect(value).toMatchObject({
      status: 'pending',
      my_role: 'mentee',
      request_note: 'Türev',
      course: { id: 1, code: 'BYM105' },
      mentor: { full_name: 'Zeynep Arslan', mentor_id: 2 },
      allowed_actions: ['cancel'],
    })

    const slots = await run(mock.getAvailableSlots(2))
    expect(slots.value.map((slot) => slot.id)).not.toContain(1)
  })

  it.each([
    ['olmayan slot', { slotId: 999, courseId: 1 }, 404, 'Uygunluk aralığı bulunamadı.'],
    [
      'mentörün vermediği ders',
      { slotId: 1, courseId: 2 },
      409,
      'Seçilen ders bu mentörün dersleri arasında değil.',
    ],
    ['dolu slot', { slotId: 8, courseId: 6 }, 409, 'Bu uygunluk aralığı dolu.'],
    [
      '500 karakteri aşan not',
      { slotId: 1, courseId: 1, requestNote: 'a'.repeat(501) },
      422,
      'Not en fazla 500 karakter olabilir.',
    ],
  ])('%s için hata döner', async (_name, data, status, detail) => {
    const { error } = await run(mock.createAppointment(data))
    expect(error).toMatchObject({ status, detail })
  })

  it('500 karakterlik not kabul edilir (sınır değer)', async () => {
    const { value } = await run(
      mock.createAppointment({ slotId: 1, courseId: 1, requestNote: 'a'.repeat(500) }),
    )
    expect(value.status).toBe('pending')
  })

  it('aynı saatte ikinci aktif randevuya izin vermez (A4)', async () => {
    await run(mock.createAppointment({ slotId: 2, courseId: 1 })) // Zeynep, yarın 14:00
    const { error } = await run(mock.createAppointment({ slotId: 5, courseId: 2 })) // Can, aynı saat
    expect(error).toMatchObject({
      status: 409,
      detail: 'Bu saatte başka bir aktif randevunuz var.',
    })
  })

  it('başlamış slota talep kabul etmez', async () => {
    vi.setSystemTime(new Date('2027-01-05T08:00:00Z')) // slot 1 başladı (07:00Z)
    const { error } = await run(mock.createAppointment({ slotId: 1, courseId: 1 }))
    expect(error).toMatchObject({ status: 409 })
  })

  it('randevuları başlangıç saatine göre sıralar ve durum filtresi uygular', async () => {
    await run(mock.createAppointment({ slotId: 3, courseId: 3 })) // 2 gün sonra
    const all = await run(mock.listAppointments())
    // Geçmiş randevular (puanlama ekranı için örnekler) en eski başta gelir.
    expect(all.value.items.map((item) => item.status)).toEqual([
      'cancelled',
      'completed',
      'completed',
      'pending',
      'approved',
    ])
    expect(all.value.has_more).toBe(false)

    const approved = await run(mock.listAppointments({ statuses: ['approved'] }))
    expect(approved.value.items).toHaveLength(1)
  })

  it('örnek veride tarih filtreleri backend gibi uygulanır', async () => {
    const year = (n) => new Date(Date.UTC(n, 0, 1)).toISOString()
    const ids = async (filters) =>
      (await run(mock.listAppointments(filters))).value.items.map((item) => item.id)
    const all = await ids({})
    expect(await ids({ startsFrom: year(2000) })).toEqual(all)
    expect(await ids({ endsAfter: year(2000) })).toEqual(all)
    expect(await ids({ startsFrom: year(3000) })).toEqual([])
    expect(await ids({ endsAfter: year(3000) })).toEqual([])
  })

  it('sayfalama: limit aşılırsa has_more true olur', async () => {
    await run(mock.createAppointment({ slotId: 3, courseId: 3 }))
    const { value } = await run(mock.listAppointments({ limit: 1 }))
    expect(value.items).toHaveLength(1)
    expect(value.has_more).toBe(true)
  })

  it('iptal eder; iptal edilen randevuda işlem kalmaz ve slot yeniden açılır', async () => {
    const created = await run(mock.createAppointment({ slotId: 1, courseId: 1 }))
    const { value } = await run(mock.cancelAppointment(created.value.id))
    expect(value).toMatchObject({
      status: 'cancelled',
      cancelled_by_user_id: 1,
      allowed_actions: [],
    })

    const slots = await run(mock.getAvailableSlots(2))
    expect(slots.value.map((slot) => slot.id)).toContain(1)

    const again = await run(mock.cancelAppointment(created.value.id))
    expect(again.error).toMatchObject({ status: 409 })
  })

  it('olmayan randevuyu iptal etmeye çalışınca 404 döner', async () => {
    const { error } = await run(mock.cancelAppointment(999))
    expect(error).toMatchObject({ status: 404 })
  })

  it('değerlendirme: tamamlanmış randevuyu bir kez puanlar, listede my_rating görünür', async () => {
    const before = await run(mock.listAppointments({ statuses: ['completed'] }))
    expect(before.value.items.find((item) => item.id === 97).allowed_actions).toEqual(['review'])

    const { value } = await run(mock.createReview(97, { rating: 5, comment: ' ' }))
    expect(value).toMatchObject({ appointment_id: 97, rating: 5, comment: null })

    const list = await run(mock.listAppointments({ statuses: ['completed'] }))
    const rated = list.value.items.find((item) => item.id === 97)
    expect(rated).toMatchObject({ my_rating: 5, allowed_actions: [] })

    const again = await run(mock.createReview(97, { rating: 4 }))
    expect(again.error).toMatchObject({ status: 409 })
  })

  it.each([
    ['puanlanmış randevu', 98, { rating: 5 }, 409],
    ['iptal edilmiş randevu', 99, { rating: 5 }, 409],
    ['onaylı ama tamamlanmamış randevu', 100, { rating: 5 }, 409],
    ['olmayan randevu', 999, { rating: 5 }, 404],
    ['aralık dışı puan', 97, { rating: 6 }, 422],
    ['1000 karakteri aşan yorum', 97, { rating: 5, comment: 'a'.repeat(1001) }, 422],
  ])('değerlendirme reddedilir: %s', async (_, id, data, status) => {
    const { error } = await run(mock.createReview(id, data))
    expect(error).toMatchObject({ status })
  })
})
