// adminApi.js testleri (sorumlu: Miraç). Sözleşme: docs/api-contract.md §24.
// - Gerçek API modu: her fonksiyon doğru uca gider, gerekçe kırpılır (api.js sahte).
// - Örnek veri modu: durum filtresi, eskiden yeniye sıra, sayfalama, kesin karar, 404/409/422.
// - Yardımcılar: karar doğrulaması ve hata metni (403'te detail, genel doğrulama metni değil).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./api.js', async (importOriginal) => {
  const original = await importOriginal()
  return {
    ...original,
    api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  }
})

// VITE_USE_MOCK modül yüklenirken okunduğu için her mod için modül yeniden yüklenir.
async function load(useMock) {
  vi.resetModules()
  vi.stubEnv('VITE_USE_MOCK', useMock ? 'true' : 'false')
  const adminApi = await import('./adminApi.js')
  const { api, ApiError } = await import('./api.js')
  return { adminApi, api, ApiError }
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('gerçek API modu', () => {
  let adminApi
  let api

  beforeEach(async () => {
    ;({ adminApi, api } = await load(false))
    api.get.mockResolvedValue('yanıt')
    api.post.mockResolvedValue('yanıt')
  })

  it('listComplaints varsayılan → status=open&limit=20&offset=0, signal iletilir', async () => {
    const signal = new AbortController().signal
    await expect(adminApi.listComplaints(undefined, { signal })).resolves.toBe('yanıt')
    expect(api.get).toHaveBeenCalledWith('/admin/complaints?status=open&limit=20&offset=0', {
      signal,
    })
  })

  it('listComplaints durum ve sonraki sayfa', async () => {
    await adminApi.listComplaints({ status: 'dismissed', limit: 20, offset: 40 })
    expect(api.get).toHaveBeenCalledWith(
      '/admin/complaints?status=dismissed&limit=20&offset=40',
      undefined,
    )
  })

  it('listComplaintMessages → limit=100 varsayılan', async () => {
    await adminApi.listComplaintMessages(7)
    expect(api.get).toHaveBeenCalledWith(
      '/admin/complaints/7/messages?limit=100&offset=0',
      undefined,
    )
  })

  it('decideComplaint → POST, gerekçe kırpılarak gönderilir', async () => {
    await adminApi.decideComplaint(7, { status: 'resolved', reason: '  Mesajlar incelendi.  ' })
    expect(api.post).toHaveBeenCalledWith('/admin/complaints/7/decision', {
      status: 'resolved',
      reason: 'Mesajlar incelendi.',
    })
  })

  it('getAdminStats → GET /admin/stats', async () => {
    await adminApi.getAdminStats()
    expect(api.get).toHaveBeenCalledWith('/admin/stats', undefined)
  })
})

describe('örnek veri modu', () => {
  let adminApi
  let api

  beforeEach(async () => {
    vi.useFakeTimers()
    ;({ adminApi, api } = await load(true))
    adminApi.resetMockAdmin(Date.parse('2026-12-15T12:00:00Z'))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  async function call(promise) {
    const settled = promise.then(
      (value) => ({ value }),
      (error) => ({ error }),
    )
    await vi.runAllTimersAsync()
    return settled
  }

  it('açık şikâyetler eskiden yeniye; sözleşmedeki alanlar, karar null', async () => {
    const { value } = await call(adminApi.listComplaints())
    expect(value).toMatchObject({ limit: 20, offset: 0, has_more: false })
    expect(value.items.map((item) => item.id)).toEqual([3, 4, 5])
    expect(Object.keys(value.items[0]).sort()).toEqual(
      [
        'appointment_id',
        'category',
        'created_at',
        'decision',
        'description',
        'id',
        'reported_user',
        'reporter',
        'status',
      ].sort(),
    )
    expect(value.items[0].decision).toBeNull()
    expect(api.get).not.toHaveBeenCalled()
  })

  it('durum filtresi ve sayfalama: limit 1 → has_more', async () => {
    const first = (await call(adminApi.listComplaints({ status: 'open', limit: 1 }))).value
    expect(first.items.map((item) => item.id)).toEqual([3])
    expect(first.has_more).toBe(true)
    const resolved = (await call(adminApi.listComplaints({ status: 'resolved' }))).value
    expect(resolved.items).toHaveLength(1)
    expect(resolved.items[0].decision).toMatchObject({ decided_by: { full_name: 'Selin Aydın' } })
  })

  it('şikâyetin randevu mesajları eskiden yeniye; olmayan şikâyet 404', async () => {
    const { value } = await call(adminApi.listComplaintMessages(3))
    expect(value.items.map((item) => item.id)).toEqual([4, 5, 6])
    expect(value.items[0]).toEqual({
      id: 4,
      sender: { id: 2, full_name: 'Zeynep Arslan' },
      body: 'Merhaba, türev konusunu tekrar anlatabilir misin?',
      created_at: expect.any(String),
    })
    const { error } = await call(adminApi.listComplaintMessages(999))
    expect(error).toMatchObject({ status: 404, detail: 'Şikâyet bulunamadı.' })
  })

  it('karar kaydedilir, istatistik değişir; ikinci karar 409', async () => {
    const before = (await call(adminApi.getAdminStats())).value
    expect(before.complaints).toEqual({ open: 3, resolved: 1, dismissed: 1 })

    const { value } = await call(
      adminApi.decideComplaint(3, { status: 'resolved', reason: ' Hakaret doğrulandı. ' }),
    )
    expect(value).toMatchObject({
      id: 3,
      status: 'resolved',
      decision: { reason: 'Hakaret doğrulandı.', decided_by: { full_name: 'Selin Aydın' } },
    })
    const after = (await call(adminApi.getAdminStats())).value
    expect(after.complaints).toEqual({ open: 2, resolved: 2, dismissed: 1 })

    const { error } = await call(
      adminApi.decideComplaint(3, { status: 'dismissed', reason: 'Yeniden değerlendirildi.' }),
    )
    expect(error).toMatchObject({ status: 409, detail: 'Bu şikâyet için zaten karar verilmiş.' })
  })

  it('kısa gerekçe 422, olmayan şikâyet 404', async () => {
    const short = await call(adminApi.decideComplaint(3, { status: 'resolved', reason: 'kısa' }))
    expect(short.error.status).toBe(422)
    const missing = await call(
      adminApi.decideComplaint(999, { status: 'resolved', reason: 'Yeterince uzun gerekçe.' }),
    )
    expect(missing.error.status).toBe(404)
  })
})

describe('yardımcılar', () => {
  let adminApi
  let ApiError

  beforeEach(async () => {
    ;({ adminApi, ApiError } = await load(false))
  })

  it('validateDecision: karar seçilmeli, gerekçe kırpılınca 10–2000', () => {
    const { validateDecision } = adminApi
    expect(validateDecision({ status: '', reason: '' })).toEqual({
      status: 'Bir karar seç.',
      reason: 'Gerekçe en az 10 karakter olmalı.',
    })
    expect(validateDecision({ status: 'resolved', reason: `  ${'a'.repeat(9)}  ` })).toHaveProperty(
      'reason',
    )
    expect(validateDecision({ status: 'dismissed', reason: 'a'.repeat(10) })).toEqual({})
    expect(validateDecision({ status: 'resolved', reason: 'a'.repeat(2000) })).toEqual({})
    expect(validateDecision({ status: 'resolved', reason: 'a'.repeat(2001) })).toEqual({
      reason: 'Gerekçe en fazla 2000 karakter olabilir.',
    })
  })

  it('adminErrorMessage: 403 detail gösterilir; 422 listesi ve detail yoksa genel metin', () => {
    const { adminErrorMessage } = adminApi
    const forbidden = new ApiError(403, 'Bu işlem için yönetici yetkisi gerekir.', {
      hadToken: true,
    })
    expect(adminErrorMessage(forbidden)).toBe('Bu işlem için yönetici yetkisi gerekir.')
    const invalid = new ApiError(422, [{ loc: ['body', 'reason'], msg: 'short' }], {
      hadToken: true,
    })
    expect(adminErrorMessage(invalid)).toBe(invalid.message)
    expect(adminErrorMessage(new ApiError(0, null))).toMatch(/Sunucuya ulaşılamadı/)
  })

  it('durum etiketleri', () => {
    expect(adminApi.complaintStatusLabel('resolved')).toBe('Haklı bulundu')
    expect(adminApi.complaintStatusLabel('dismissed')).toBe('Reddedildi')
    expect(adminApi.complaintStatusLabel('bilinmeyen')).toBe('bilinmeyen')
  })
})
