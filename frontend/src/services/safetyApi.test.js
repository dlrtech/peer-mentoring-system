// safetyApi.js testleri (sorumlu: Berat).
// 1) Gerçek API: istekler §21-22'deki adres, yöntem ve gövdeyle mi gidiyor? (sahte fetch)
// 2) Yardımcılar: kategori etiketi, şikâyet kodu, karşı taraf, form doğrulaması (sınır değerler)
// 3) Örnek veri modu: kurallar sözleşmeyle uyumlu mu?

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  blockByAppointment,
  complaintCategoryLabel,
  complaintCode,
  counterpart,
  createComplaint,
  listBlocks,
  listComplaints,
  unblock,
  validateComplaint,
} from './safetyApi.js'

const API_URL = 'http://api.test' // vite.config.js → test.env.VITE_API_URL

function mockFetch(status, body) {
  const response =
    status === 204 ? new Response(null, { status }) : new Response(JSON.stringify(body), { status })
  const fetchMock = vi.fn().mockResolvedValue(response)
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
  it('engellemeyi yalnızca randevu kimliğiyle gönderir', async () => {
    const fetchMock = mockFetch(201, { user: { id: 7, full_name: 'Ayşe' } })
    await blockByAppointment(15)
    expect(sentRequest(fetchMock)).toEqual({
      url: `${API_URL}/blocks`,
      method: 'POST',
      body: { appointment_id: 15 },
    })
  })

  it('engellenenleri listeler ve engeli kullanıcı kimliğiyle kaldırır (204)', async () => {
    let fetchMock = mockFetch(200, { items: [] })
    await expect(listBlocks()).resolves.toEqual({ items: [] })
    expect(sentRequest(fetchMock)).toMatchObject({ url: `${API_URL}/blocks`, method: 'GET' })

    fetchMock = mockFetch(204)
    await expect(unblock(7)).resolves.toBeNull()
    expect(sentRequest(fetchMock)).toMatchObject({ url: `${API_URL}/blocks/7`, method: 'DELETE' })
  })

  it('şikâyeti randevu adresine, açıklamayı kırpılmış olarak gönderir', async () => {
    const fetchMock = mockFetch(201, { id: 3 })
    await createComplaint(15, { category: 'no_show', description: '  Seansa hiç gelmedi.  ' })
    expect(sentRequest(fetchMock)).toEqual({
      url: `${API_URL}/appointments/15/complaints`,
      method: 'POST',
      body: { category: 'no_show', description: 'Seansa hiç gelmedi.' },
    })
  })

  it('açtığım şikâyetleri listeler', async () => {
    const fetchMock = mockFetch(200, { items: [] })
    await listComplaints()
    expect(sentRequest(fetchMock)).toMatchObject({ url: `${API_URL}/complaints`, method: 'GET' })
  })

  it('sunucunun Türkçe hata metnini detail içinde taşır', async () => {
    mockFetch(403, { detail: 'Bu kullanıcıyla yeni randevu veya mesaj oluşturulamaz.' })
    await expect(blockByAppointment(15)).rejects.toMatchObject({
      status: 403,
      detail: 'Bu kullanıcıyla yeni randevu veya mesaj oluşturulamaz.',
    })
  })
})

describe('yardımcılar', () => {
  it('kategori etiketlerini Türkçe gösterir, bilinmeyeni olduğu gibi bırakır', () => {
    expect(complaintCategoryLabel('no_show')).toBe('Seansa gelmedi')
    expect(complaintCategoryLabel('harassment')).toBe('Hakaret / taciz')
    expect(complaintCategoryLabel('yeni_kategori')).toBe('yeni_kategori')
  })

  it('şikâyet kodunu kimlik ve Türkiye saatine göre yıldan üretir', () => {
    expect(complaintCode({ id: 3, created_at: '2026-12-09T15:05:00Z' })).toBe('SK-2026-0003')
    expect(complaintCode({ id: 12345, created_at: '2026-06-01T10:00:00Z' })).toBe('SK-2026-12345')
    // UTC'de 31 Aralık 21:30, Türkiye'de 1 Ocak 00:30 → yeni yıl
    expect(complaintCode({ id: 1, created_at: '2026-12-31T21:30:00Z' })).toBe('SK-2027-0001')
  })

  it('karşı tarafı rolüme göre bulur', () => {
    const appointment = { mentor: { id: 7 }, mentee: { id: 9 } }
    expect(counterpart({ ...appointment, my_role: 'mentee' })).toEqual({ id: 7 })
    expect(counterpart({ ...appointment, my_role: 'mentor' })).toEqual({ id: 9 })
  })

  it('açıklamayı kırptıktan sonra 10-2000 karakter sınırını uygular', () => {
    const check = (description) => validateComplaint({ category: 'other', description })
    expect(check('a'.repeat(9)).description).toBe('Açıklama en az 10 karakter olmalı.')
    expect(check(`   ${'a'.repeat(9)}   `).description).toBeDefined() // boşluklar sayılmaz
    expect(check('a'.repeat(10))).toEqual({})
    expect(check('a'.repeat(2000))).toEqual({})
    expect(check('a'.repeat(2001)).description).toBe('Açıklama en fazla 2000 karakter olabilir.')
  })

  it('neden seçilmemişse veya bilinmeyen bir nedense hata verir', () => {
    const description = 'Yeterince uzun bir açıklama.'
    expect(validateComplaint({ category: '', description })).toEqual({ category: 'Bir neden seç.' })
    expect(validateComplaint({ category: 'ceza', description }).category).toBe('Bir neden seç.')
  })
})

// Örnek veri appointmentApi'nin örnek randevularını kullanır: 100 numaralı randevu,
// mentörü Can Demir (kullanıcı 103) olan onaylı randevudur.

const NOW = new Date('2027-01-04T09:00:00Z')

async function loadMockApi() {
  vi.stubEnv('VITE_USE_MOCK', 'true')
  vi.resetModules()
  return import('./safetyApi.js')
}

// Örnek randevu listesi 300 ms bekler; sahte saat ilerletilir. Hata da sonuç olarak döner.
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

  it('randevunun karşı tarafını engeller; ikinci kez 409 döner', async () => {
    const { value } = await run(mock.blockByAppointment(100))
    expect(value).toEqual({
      user: { id: 103, full_name: 'Can Demir' },
      created_at: expect.any(String), // örnek liste beklediği için saat 300 ms ilerler
    })

    const { error } = await run(mock.blockByAppointment(100))
    expect(error).toMatchObject({ status: 409, detail: 'Bu kullanıcı zaten engellenmiş.' })
  })

  it('olmayan randevu için 404 döner', async () => {
    const { error } = await run(mock.blockByAppointment(999))
    expect(error).toMatchObject({ status: 404, detail: 'Randevu bulunamadı.' })
  })

  it('engeli kaldırır; olmayan engel için 404 döner', async () => {
    await run(mock.blockByAppointment(100))
    expect((await run(mock.listBlocks())).value.items).toHaveLength(1)

    expect((await run(mock.unblock(103))).value).toBeNull()
    expect((await run(mock.listBlocks())).value.items).toEqual([])

    const { error } = await run(mock.unblock(103))
    expect(error).toMatchObject({ status: 404, detail: 'Engelleme bulunamadı.' })
  })

  it('şikâyet açar (open, karşı taraf, kırpılmış açıklama); aynı randevuya ikincisi 409', async () => {
    const data = { category: 'no_show', description: '  Seansa hiç gelmedi.  ' }
    const { value } = await run(mock.createComplaint(100, data))
    expect(value).toEqual({
      id: 1,
      appointment_id: 100,
      reported_user: { id: 103, full_name: 'Can Demir' },
      category: 'no_show',
      description: 'Seansa hiç gelmedi.',
      status: 'open',
      created_at: expect.any(String), // örnek liste beklediği için saat 300 ms ilerler
    })
    expect((await run(mock.listComplaints())).value.items).toHaveLength(1)

    const { error } = await run(mock.createComplaint(100, data))
    expect(error).toMatchObject({
      status: 409,
      detail: 'Bu randevu için zaten şikâyet oluşturdunuz.',
    })
  })

  it('geçersiz şikâyeti 422 ile reddeder', async () => {
    const { error } = await run(
      mock.createComplaint(100, { category: 'other', description: 'kısa' }),
    )
    expect(error).toMatchObject({ status: 422 })
  })
})
