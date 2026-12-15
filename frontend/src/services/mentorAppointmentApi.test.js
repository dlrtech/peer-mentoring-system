// mentorAppointmentApi.js testleri (sorumlu: Miraç). Sözleşme: §18 (randevular), §20 (uygunluk).
// - Gerçek API modu: doğru uç, doğru gövde (api.js sahte).
// - Örnek veri modu: çakışma, geçmiş saat, durum geçişleri, allowed_actions, sayfalama.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./api.js', async (importOriginal) => {
  const original = await importOriginal()
  return {
    ...original,
    api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  }
})

async function load(useMock) {
  vi.resetModules()
  vi.stubEnv('VITE_USE_MOCK', useMock ? 'true' : 'false')
  const mod = await import('./mentorAppointmentApi.js')
  const { api, ApiError } = await import('./api.js')
  return { mod, api, ApiError }
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('detailMessage', () => {
  it('sunucunun Türkçe detail metni varsa onu, yoksa api.js mesajını verir', async () => {
    const { mod, ApiError } = await load(false)
    expect(mod.detailMessage(new ApiError(409, 'Bu uygunluk aralığı dolu.'))).toBe(
      'Bu uygunluk aralığı dolu.',
    )
    expect(mod.detailMessage(new ApiError(422, [{ loc: ['body', 'x'], msg: 'bad' }]))).toBe(
      'Bazı alanlar geçersiz. Lütfen kontrol et.',
    )
    expect(mod.detailMessage(new ApiError(500, '  '))).toMatch(/^Sunucuda bir hata/)
    expect(mod.detailMessage(new Error('düz hata'))).toBe('düz hata')
  })
})

describe('gerçek API modu', () => {
  let mod
  let api

  beforeEach(async () => {
    ;({ mod, api } = await load(false))
    for (const method of ['get', 'post', 'patch']) api[method].mockResolvedValue('yanıt')
  })

  it('listSlots → GET /availability-slots', async () => {
    await expect(mod.listSlots()).resolves.toBe('yanıt')
    expect(api.get).toHaveBeenCalledWith('/availability-slots')
  })

  it('createSlot → POST /availability-slots, yalnız iki alan', async () => {
    await mod.createSlot({ starts_at: 'a', ends_at: 'b', fazla: 1 })
    expect(api.post).toHaveBeenCalledWith('/availability-slots', { starts_at: 'a', ends_at: 'b' })
  })

  it('deactivateSlot → PATCH /availability-slots/{id}/deactivate', async () => {
    await mod.deactivateSlot(5)
    expect(api.patch).toHaveBeenCalledWith('/availability-slots/5/deactivate')
  })

  it('listRequests → role=mentor, virgülle durumlar, sayfa; signal iletilir', async () => {
    const signal = new AbortController().signal
    await mod.listRequests({ statuses: ['completed', 'rejected'], offset: 20 }, { signal })
    expect(api.get).toHaveBeenCalledWith(
      '/appointments?role=mentor&status=completed,rejected&limit=20&offset=20',
      { signal },
    )
  })

  it.each(['approve', 'reject', 'cancel', 'complete'])(
    'actOnRequest(%s) → PATCH',
    async (action) => {
      await mod.actOnRequest(15, action)
      expect(api.patch).toHaveBeenCalledWith(`/appointments/15/${action}`)
    },
  )

  it('bilinmeyen işlem istek atmadan hata verir', () => {
    expect(() => mod.actOnRequest(15, 'delete')).toThrow('Bilinmeyen randevu işlemi: delete')
    expect(api.patch).not.toHaveBeenCalled()
  })

  it('filtreler sözleşmedeki durumlara karşılık gelir', () => {
    expect(mod.REQUEST_FILTERS.pending.statuses).toEqual(['pending'])
    expect(mod.REQUEST_FILTERS.approved.statuses).toEqual(['approved'])
    expect(mod.REQUEST_FILTERS.past.statuses).toEqual(['completed', 'rejected', 'cancelled'])
  })
})

describe('örnek veri modu', () => {
  const NOW = Date.parse('2027-01-10T09:00:00Z')
  let mod
  let api

  beforeEach(async () => {
    vi.useFakeTimers({ now: NOW })
    ;({ mod, api } = await load(true))
    mod.resetMockMentorAppointments(NOW)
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

  const pending = () => call(mod.listRequests({ statuses: ['pending'] }))

  it('aktif saatler başlangıca göre sıralı; gerçek API çağrılmaz', async () => {
    const { value } = await call(mod.listSlots())
    expect(value).toHaveLength(5)
    const starts = value.map((slot) => Date.parse(slot.starts_at))
    expect([...starts].sort((a, b) => a - b)).toEqual(starts)
    expect(api.get).not.toHaveBeenCalled()
  })

  it('yeni saat eklenir; çakışan saat 409, geçmiş saat ve ters aralık 422', async () => {
    const ok = await call(
      mod.createSlot({ starts_at: '2027-01-20T09:00:00Z', ends_at: '2027-01-20T10:00:00Z' }),
    )
    expect(ok.value).toMatchObject({ is_active: true, ends_at: '2027-01-20T10:00:00Z' })
    const clash = await call(
      mod.createSlot({ starts_at: '2027-01-20T09:30:00Z', ends_at: '2027-01-20T10:30:00Z' }),
    )
    expect(clash.error).toMatchObject({ status: 409 })
    // Uç uca aralık çakışma sayılmaz.
    const edge = await call(
      mod.createSlot({ starts_at: '2027-01-20T10:00:00Z', ends_at: '2027-01-20T11:00:00Z' }),
    )
    expect(edge.value).toBeTruthy()
    const past = await call(
      mod.createSlot({ starts_at: '2027-01-01T09:00:00Z', ends_at: '2027-01-01T10:00:00Z' }),
    )
    expect(past.error.detail).toBe('Başlangıç zamanı gelecekte olmalıdır.')
    const reversed = await call(
      mod.createSlot({ starts_at: '2027-01-20T12:00:00Z', ends_at: '2027-01-20T12:00:00Z' }),
    )
    expect(reversed.error.status).toBe(422)
  })

  it('boş saat kaldırılır; talepli saat 409; olmayan saat 404', async () => {
    const slots = (await call(mod.listSlots())).value
    const requests = (await pending()).value.items
    const busy = slots.find((slot) => slot.id === requests[0].slot.id)
    const free = slots.find((slot) => slot.starts_at === '2027-01-11T15:00:00Z')
    expect((await call(mod.deactivateSlot(busy.id))).error.status).toBe(409)
    expect((await call(mod.deactivateSlot(free.id))).value.is_active).toBe(false)
    expect((await call(mod.listSlots())).value).toHaveLength(4)
    expect((await call(mod.deactivateSlot(999))).error.status).toBe(404)
  })

  it('bekleyen talepler: onayla/reddet; onay sonrası iptal; geçmiş onaylı → tamamla', async () => {
    const { items } = (await pending()).value
    expect(items.map((item) => item.allowed_actions)).toEqual([
      ['approve', 'reject'],
      ['approve', 'reject'],
    ])
    const approved = (await call(mod.actOnRequest(items[0].id, 'approve'))).value
    // Onaylı randevuda mesajlaşma açık (Faz 5, §19).
    expect(approved).toMatchObject({ status: 'approved', allowed_actions: ['cancel', 'message'] })
    const list = (await call(mod.listRequests({ statuses: ['approved'] }))).value.items
    expect(list.map((item) => item.allowed_actions)).toEqual([
      ['complete', 'message'],
      ['cancel', 'message'],
      ['cancel', 'message'],
    ])
    expect((await call(mod.actOnRequest(list[0].id, 'complete'))).value.status).toBe('completed')
  })

  it('izin verilmeyen işlem 409, olmayan randevu 404', async () => {
    const { items } = (await pending()).value
    expect((await call(mod.actOnRequest(items[0].id, 'complete'))).error.status).toBe(409)
    expect((await call(mod.actOnRequest(999, 'approve'))).error.status).toBe(404)
  })

  it('başlangıcı geçmiş bekleyen talep yalnızca reddedilebilir; süren onaylıda yalnız mesaj', async () => {
    const approved = (await call(mod.listRequests({ statuses: ['approved'] }))).value.items
    const upcoming = approved.find((item) => item.allowed_actions.includes('cancel'))
    // Onaylı randevunun başlangıcından 1 dk sonrası: bekleyen iki talebin de saati geçmiş olur.
    vi.setSystemTime(Date.parse(upcoming.slot.starts_at) + 60 * 1000)
    const later = (await pending()).value.items
    expect(later.map((item) => item.allowed_actions)).toEqual([['reject'], ['reject']])
    const now = (await call(mod.listRequests({ statuses: ['approved'] }))).value.items
    expect(now.find((item) => item.id === upcoming.id).allowed_actions).toEqual(['message'])
  })

  it('sayfalama: limit ve has_more', async () => {
    const first = (await call(mod.listRequests({ statuses: ['pending'], limit: 1 }))).value
    expect(first).toMatchObject({ limit: 1, offset: 0, has_more: true })
    const second = (await call(mod.listRequests({ statuses: ['pending'], limit: 1, offset: 1 })))
      .value
    expect(second.has_more).toBe(false)
    expect(second.items[0].id).not.toBe(first.items[0].id)
  })
})
