// messageApi.js testleri (sorumlu: Berat). Sözleşme: §19, Faz 5 mesajlaşma kuralı.
// - Kurallar: mesaj bölümü ne zaman görünür, ne zaman gönderilebilir.
// - Gerçek API: doğru uç, doğru gövde (api.js sahte); sayfaların toplanması.
// - Örnek veri modu: listeleme, gönderme, boş mesajın reddi.

import { afterEach, describe, expect, it, vi } from 'vitest'

vi.mock('./api.js', async (importOriginal) => {
  const original = await importOriginal()
  return { ...original, api: { get: vi.fn(), post: vi.fn() } }
})

async function load(useMock) {
  vi.resetModules()
  vi.stubEnv('VITE_USE_MOCK', useMock ? 'true' : 'false')
  const mod = await import('./messageApi.js')
  const { api, ApiError } = await import('./api.js')
  return { mod, api, ApiError }
}

afterEach(() => {
  vi.unstubAllEnvs()
  vi.clearAllMocks()
})

const appt = (status, overrides = {}) => ({
  id: 7,
  status,
  allowed_actions: [],
  responded_at: null,
  ...overrides,
})

describe('kurallar', () => {
  it('gönderme izni yalnız allowed_actions içindeki "message" ile gelir', async () => {
    const { mod } = await load(false)
    expect(mod.canSendMessage(appt('approved', { allowed_actions: ['cancel', 'message'] }))).toBe(
      true,
    )
    expect(mod.canSendMessage(appt('approved', { allowed_actions: ['cancel'] }))).toBe(false)
    expect(mod.canSendMessage(undefined)).toBe(false)
  })

  it('bekleyen ve reddedilen randevuda mesaj bölümü yok', async () => {
    const { mod } = await load(false)
    expect(mod.canViewMessages(appt('pending', { allowed_actions: ['cancel'] }))).toBe(false)
    expect(mod.canViewMessages(appt('rejected', { responded_at: '2026-12-10T10:00:00Z' }))).toBe(
      false,
    )
  })

  it('onaylı randevuda bölüm görünür; izin yoksa (engelleme) salt okunur', async () => {
    const { mod } = await load(false)
    const blocked = appt('approved', { allowed_actions: ['cancel'] })
    expect(mod.canViewMessages(blocked)).toBe(true)
    expect(mod.readOnlyReason(blocked)).toMatch(/şu an yeni mesaj gönderemezsin/)
  })

  it('onaydan sonra kapanan randevuda eski mesajlar okunur; onaysız iptalde bölüm yok', async () => {
    const { mod } = await load(false)
    const responded = { responded_at: '2026-12-10T10:00:00Z' }
    expect(mod.canViewMessages(appt('completed', responded))).toBe(true)
    expect(mod.canViewMessages(appt('cancelled', responded))).toBe(true)
    expect(mod.canViewMessages(appt('cancelled'))).toBe(false)
    expect(mod.readOnlyReason(appt('completed', responded))).toMatch(/Randevu kapandığı için/)
  })

  it('boş, yalnız boşluk ya da 2000 karakteri aşan mesajı göndermez', async () => {
    const { mod } = await load(false)
    expect(mod.messageProblem('   \n ')).toBe('Göndermek için bir mesaj yaz.')
    expect(mod.messageProblem(` ${'a'.repeat(2000)} `)).toBeNull()
    expect(mod.messageProblem('a'.repeat(2001))).toBe('Mesaj en fazla 2000 karakter olabilir.')
  })

  it('hata metinleri: 409 ve 404 sabit, 403 backend metni', async () => {
    const { mod, ApiError } = await load(false)
    expect(mod.messageErrorMessage(new ApiError(409, 'x'))).toBe(
      'Bu randevuda artık yeni mesaj gönderilemez.',
    )
    expect(mod.messageErrorMessage(new ApiError(404, 'x'))).toMatch(/Randevu bulunamadı/)
    const blocked = new ApiError(403, 'Bu kullanıcıyla yeni randevu veya mesaj oluşturulamaz.')
    expect(mod.messageErrorMessage(blocked)).toBe(
      'Bu kullanıcıyla yeni randevu veya mesaj oluşturulamaz.',
    )
  })
})

describe('gerçek API', () => {
  it('mesajları sözleşmedeki adresten ister, gövdeyi kırpıp gönderir', async () => {
    const { mod, api } = await load(false)
    api.get.mockResolvedValue({ items: [], limit: 50, offset: 0, has_more: false })
    api.post.mockResolvedValue({ id: 1 })

    await mod.listMessages(15, { limit: 50, offset: 0 })
    expect(api.get).toHaveBeenCalledWith('/appointments/15/messages?limit=50&offset=0', undefined)

    await mod.sendMessage(15, '  Merhaba  ')
    expect(api.post).toHaveBeenCalledWith('/appointments/15/messages', { body: 'Merhaba' })
  })

  it('has_more bitene kadar sayfaları eskiden yeniye toplar', async () => {
    const { mod, api } = await load(false)
    const page = (ids, hasMore) => ({ items: ids.map((id) => ({ id })), has_more: hasMore })
    api.get.mockResolvedValueOnce(page([1, 2], true)).mockResolvedValueOnce(page([3], false))

    const { items, hasMore } = await mod.listAllMessages(15)
    expect(items.map((item) => item.id)).toEqual([1, 2, 3])
    expect(hasMore).toBe(false)
    expect(api.get).toHaveBeenNthCalledWith(
      2,
      '/appointments/15/messages?limit=50&offset=50',
      undefined,
    )
  })

  it('10 sayfada durur, kalan olduğunu bildirir; sonraki çağrı verilen konumdan devam eder', async () => {
    const { mod, api } = await load(false)
    api.get.mockResolvedValue({ items: [{ id: 1 }], has_more: true })

    const first = await mod.listAllMessages(15)
    expect(api.get).toHaveBeenCalledTimes(10)
    expect(first.hasMore).toBe(true)

    api.get.mockClear()
    api.get.mockResolvedValueOnce({ items: [{ id: 2 }], has_more: false })
    const next = await mod.listAllMessages(15, undefined, 500)
    expect(api.get).toHaveBeenCalledWith('/appointments/15/messages?limit=50&offset=500', undefined)
    expect(next).toEqual({ items: [{ id: 2 }], hasMore: false })
  })
})

describe('örnek veri modu', () => {
  it('onaylı örnek randevunun konuşmasını verir; gönderilen mesaj listeye eklenir', async () => {
    const { mod } = await load(true)
    const { items: before } = await mod.listAllMessages(100)
    expect(before.length).toBeGreaterThan(0)
    expect(before.some((item) => item.is_mine)).toBe(true)

    const sent = await mod.sendMessage(100, '  Görüşürüz!  ')
    expect(sent).toMatchObject({ body: 'Görüşürüz!', is_mine: true, appointment_id: 100 })
    const { items: after } = await mod.listAllMessages(100)
    expect(after.at(-1)).toMatchObject({ id: sent.id, body: 'Görüşürüz!' })
  })

  it('boş mesajı 422 ile reddeder', async () => {
    const { mod } = await load(true)
    await expect(mod.sendMessage(100, '   ')).rejects.toMatchObject({ status: 422 })
  })
})
