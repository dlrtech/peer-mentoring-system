// notificationApi.js testleri (sorumlu: Miraç). Sözleşme: docs/api-contract.md §16.
// - Gerçek API modu: her fonksiyon doğru uca gider (api.js sahte).
// - Örnek veri modu: sayfalama, has_more, aralık dışı 422, okundu işaretleme, 404.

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
  const notificationApi = await import('./notificationApi.js')
  const { api } = await import('./api.js')
  return { notificationApi, api }
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('gerçek API modu', () => {
  let notificationApi
  let api

  beforeEach(async () => {
    ;({ notificationApi, api } = await load(false))
    api.get.mockResolvedValue('yanıt')
    api.patch.mockResolvedValue('yanıt')
  })

  it('listNotifications varsayılan sayfa → limit=20&offset=0, signal iletilir', async () => {
    const signal = new AbortController().signal
    await expect(notificationApi.listNotifications(undefined, { signal })).resolves.toBe('yanıt')
    expect(api.get).toHaveBeenCalledWith('/notifications?limit=20&offset=0', { signal })
  })

  it('listNotifications sonraki sayfa → offset', async () => {
    await notificationApi.listNotifications({ limit: 20, offset: 40 })
    expect(api.get).toHaveBeenCalledWith('/notifications?limit=20&offset=40', undefined)
  })

  it('getUnreadCount → GET /notifications/unread-count', async () => {
    await notificationApi.getUnreadCount()
    expect(api.get).toHaveBeenCalledWith('/notifications/unread-count', undefined)
  })

  it('markRead → PATCH /notifications/{id}/read', async () => {
    await notificationApi.markRead(42)
    expect(api.patch).toHaveBeenCalledWith('/notifications/42/read')
  })

  it('markAllRead → PATCH /notifications/read-all', async () => {
    await notificationApi.markAllRead()
    expect(api.patch).toHaveBeenCalledWith('/notifications/read-all')
  })

  it('resetMockNotifications gerçek modda istek atmaz', () => {
    notificationApi.resetMockNotifications()
    expect(api.get).not.toHaveBeenCalled()
  })
})

describe('örnek veri modu', () => {
  let notificationApi
  let api

  beforeEach(async () => {
    vi.useFakeTimers()
    ;({ notificationApi, api } = await load(true))
    notificationApi.resetMockNotifications(Date.parse('2026-12-10T12:00:00Z'))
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

  it('ilk sayfa: 20 kayıt, en yeni önce, has_more true; sözleşmedeki alanlar', async () => {
    const { value } = await call(notificationApi.listNotifications())
    expect(value).toMatchObject({ limit: 20, offset: 0, has_more: true })
    expect(value.items).toHaveLength(20)
    const times = value.items.map((item) => item.created_at)
    expect([...times].sort().reverse()).toEqual(times)
    expect(value.items[0]).toEqual({
      id: 24,
      type: 'appointment_requested',
      message: 'Zeynep Arslan size randevu talebi gönderdi.',
      actor: { id: 2, full_name: 'Zeynep Arslan' },
      appointment_id: 100,
      is_read: false,
      created_at: '2026-12-10T12:00:00Z',
    })
    expect(api.get).not.toHaveBeenCalled()
  })

  it('son sayfa: kalan 4 kayıt, has_more false; sayfa dışı boş liste', async () => {
    const last = (await call(notificationApi.listNotifications({ limit: 20, offset: 20 }))).value
    expect(last.items).toHaveLength(4)
    expect(last.has_more).toBe(false)
    const beyond = (await call(notificationApi.listNotifications({ limit: 20, offset: 99 }))).value
    expect(beyond).toMatchObject({ items: [], has_more: false })
  })

  it.each([
    [{ limit: 0, offset: 0 }, 'limit'],
    [{ limit: 51, offset: 0 }, 'limit'],
    [{ limit: 20, offset: -1 }, 'offset'],
  ])('aralık dışı %j → 422 (%s)', async (page, field) => {
    const { error } = await call(notificationApi.listNotifications(page))
    expect(error.status).toBe(422)
    expect(error.fieldErrors).toHaveProperty(field)
  })

  it('sınır değerleri limit 1 ve 50 kabul edilir', async () => {
    expect((await call(notificationApi.listNotifications({ limit: 1 }))).value.items).toHaveLength(
      1,
    )
    expect((await call(notificationApi.listNotifications({ limit: 50 }))).value).toMatchObject({
      has_more: false,
    })
  })

  it('okunmamış sayısı 5; tek okundu işaretleme sayıyı düşürür, tekrar işaretlemek 200', async () => {
    expect((await call(notificationApi.getUnreadCount())).value).toEqual({ unread_count: 5 })
    expect((await call(notificationApi.markRead(24))).value).toMatchObject({
      id: 24,
      is_read: true,
    })
    expect((await call(notificationApi.markRead(24))).value.is_read).toBe(true)
    expect((await call(notificationApi.getUnreadCount())).value.unread_count).toBe(4)
  })

  it('olmayan bildirim → 404', async () => {
    expect((await call(notificationApi.markRead(999))).error.status).toBe(404)
  })

  it('tümünü okundu: updated = okunmamış sayısı; ikinci kez 0', async () => {
    expect((await call(notificationApi.markAllRead())).value).toEqual({ updated: 5 })
    expect((await call(notificationApi.markAllRead())).value).toEqual({ updated: 0 })
    expect((await call(notificationApi.getUnreadCount())).value.unread_count).toBe(0)
  })

  it('dönen nesne kopyadır; değiştirmek örnek veriyi bozmaz', async () => {
    const first = (await call(notificationApi.listNotifications())).value
    first.items[0].is_read = true
    expect((await call(notificationApi.getUnreadCount())).value.unread_count).toBe(5)
  })
})
