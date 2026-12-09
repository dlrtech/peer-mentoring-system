// api.js için beyaz kutu testleri (sorumlu: Berat).
// Gerçek sunucu yerine sahte fetch kullanılır; apiRequest'in her dalı ayrı ayrı denenir.

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  api,
  ApiError,
  apiRequest,
  clearToken,
  formatWait,
  getToken,
  setToken,
  setUnauthorizedHandler,
} from './api.js'

const API_URL = 'http://api.test' // vite.config.js → test.env.VITE_API_URL

// Sahte sunucu yanıtı: fetch bir kez çağrılınca bunu döndürür.
function mockResponse(status, body, headers = {}) {
  const text = body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body)
  const response = new Response(status === 204 ? null : text, { status, headers })
  const fetchMock = vi.fn().mockResolvedValue(response)
  vi.stubGlobal('fetch', fetchMock)
  return fetchMock
}

// apiRequest'in fırlattığı hatayı yakalayıp döndürür.
async function catchError(promise) {
  try {
    await promise
  } catch (error) {
    return error
  }
  throw new Error('Hata bekleniyordu ama istek başarılı oldu')
}

beforeEach(() => {
  clearToken()
  setUnauthorizedHandler(null)
})

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('token yönetimi', () => {
  it('setToken / getToken / clearToken belleği günceller', () => {
    expect(getToken()).toBeNull()
    setToken('abc')
    expect(getToken()).toBe('abc')
    clearToken()
    expect(getToken()).toBeNull()
  })

  it('boş token null olarak saklanır', () => {
    setToken('')
    expect(getToken()).toBeNull()
  })
})

describe('apiRequest: başarılı istekler', () => {
  it('JSON yanıtı çözümleyip döndürür', async () => {
    const fetchMock = mockResponse(200, { id: 1 })
    await expect(apiRequest('/auth/me')).resolves.toEqual({ id: 1 })
    expect(fetchMock).toHaveBeenCalledWith(
      `${API_URL}/auth/me`,
      expect.objectContaining({ method: 'GET', body: undefined }),
    )
  })

  it('204 yanıtında null döner', async () => {
    mockResponse(204)
    await expect(api.delete('/mentors/courses/1')).resolves.toBeNull()
  })

  it('boş veya JSON olmayan gövdede null döner', async () => {
    mockResponse(200, '')
    await expect(api.get('/bos')).resolves.toBeNull()
    mockResponse(200, 'düz metin')
    await expect(api.get('/metin')).resolves.toBeNull()
  })

  it('gövde varsa JSON olarak gönderir ve Content-Type ekler', async () => {
    const fetchMock = mockResponse(201, { id: 5 })
    await api.post('/auth/register', { email: 'a@b.co' })
    const [, options] = fetchMock.mock.calls[0]
    expect(options.method).toBe('POST')
    expect(options.body).toBe('{"email":"a@b.co"}')
    expect(options.headers['Content-Type']).toBe('application/json')
  })

  it('gövde yoksa Content-Type eklemez', async () => {
    const fetchMock = mockResponse(200, {})
    await api.post('/auth/resend-verification')
    const [, options] = fetchMock.mock.calls[0]
    expect(options.body).toBeUndefined()
    expect(options.headers['Content-Type']).toBeUndefined()
  })

  it('token varsa Authorization başlığı ekler, yoksa eklemez', async () => {
    let fetchMock = mockResponse(200, {})
    await api.get('/auth/me')
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBeUndefined()

    setToken('gizli-token')
    fetchMock = mockResponse(200, {})
    await api.get('/auth/me')
    expect(fetchMock.mock.calls[0][1].headers.Authorization).toBe('Bearer gizli-token')
  })

  it("iptal sinyalini (signal) fetch'e iletir", async () => {
    const fetchMock = mockResponse(200, {})
    const controller = new AbortController()
    await api.get('/mentors/search', { signal: controller.signal })
    expect(fetchMock.mock.calls[0][1].signal).toBe(controller.signal)
  })

  it('özel başlıkları korur, Accept varsayılanını ezebilir', async () => {
    const fetchMock = mockResponse(200, {})
    await api.get('/x', { headers: { 'X-Ornek': 'evet', Accept: 'text/plain' } })
    const { headers } = fetchMock.mock.calls[0][1]
    expect(headers['X-Ornek']).toBe('evet')
    expect(headers.Accept).toBe('text/plain')
  })

  it('put ve patch doğru metodu kullanır', async () => {
    let fetchMock = mockResponse(200, {})
    await api.put('/x', { a: 1 })
    expect(fetchMock.mock.calls[0][1].method).toBe('PUT')
    fetchMock = mockResponse(200, {})
    await api.patch('/x', { a: 1 })
    expect(fetchMock.mock.calls[0][1].method).toBe('PATCH')
  })
})

describe('apiRequest: ağ hataları', () => {
  it('sunucuya ulaşılamazsa status 0 ile ApiError fırlatır', async () => {
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new TypeError('Failed to fetch')))
    const error = await catchError(api.get('/auth/me'))
    expect(error).toBeInstanceOf(ApiError)
    expect(error.status).toBe(0)
    expect(error.message).toBe('Sunucuya ulaşılamadı. Bağlantını kontrol edip tekrar dene.')
  })

  it('istek iptal edilirse (AbortError) hatayı olduğu gibi iletir', async () => {
    const abort = new DOMException('İptal', 'AbortError')
    vi.stubGlobal('fetch', vi.fn().mockRejectedValue(abort))
    await expect(api.get('/auth/me')).rejects.toBe(abort)
  })
})

describe('apiRequest: HTTP hataları', () => {
  it.each([
    [400, 'İstek işlenemedi. Bilgileri kontrol edip tekrar dene.'],
    [403, 'Hesabın henüz doğrulanmadı. Doğrulama tamamlanınca bu işlemi yapabilirsin.'],
    [404, 'Aradığın kayıt bulunamadı.'],
    [409, 'Bu kayıt zaten var.'],
    [500, 'Sunucuda bir hata oluştu. Lütfen daha sonra tekrar dene.'],
    [503, 'Sunucuda bir hata oluştu. Lütfen daha sonra tekrar dene.'],
    [418, 'İstek işlenemedi. Bilgileri kontrol edip tekrar dene.'],
  ])('%i durumunda Türkçe mesaj verir', async (status, message) => {
    mockResponse(status, { detail: 'english detail' })
    const error = await catchError(api.get('/x'))
    expect(error.status).toBe(status)
    expect(error.message).toBe(message)
    // Backend'in ham mesajı ekrana basılmaz, yalnızca detail'de tutulur.
    expect(error.detail).toBe('english detail')
  })

  it('gövdesiz hata yanıtında detail null olur', async () => {
    mockResponse(500, '')
    const error = await catchError(api.get('/x'))
    expect(error.detail).toBeNull()
  })
})

describe('apiRequest: 401', () => {
  it('token yokken "giriş yapmalısın" der ve oturum kapatma çağrılmaz', async () => {
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    mockResponse(401, { detail: 'Not authenticated' })
    const error = await catchError(api.get('/mentors/profile'))
    expect(error.message).toBe('Bu sayfa için giriş yapmalısın.')
    expect(handler).not.toHaveBeenCalled()
  })

  it('token varken "oturum geçersiz" der ve oturum kapatma çağrılır', async () => {
    const handler = vi.fn()
    setUnauthorizedHandler(handler)
    setToken('suresi-dolmus')
    mockResponse(401, { detail: 'Could not validate credentials' })
    const error = await catchError(api.get('/auth/me'))
    expect(error.message).toBe('Oturumun geçersiz veya süresi dolmuş. Lütfen tekrar giriş yap.')
    expect(handler).toHaveBeenCalledTimes(1)
  })

  it('fonksiyon olmayan handler yok sayılır', async () => {
    setUnauthorizedHandler('fonksiyon değil')
    setToken('t')
    mockResponse(401, {})
    const error = await catchError(api.get('/auth/me'))
    expect(error.status).toBe(401)
  })
})

describe('apiRequest: 422 alan hataları', () => {
  it('FastAPI hata listesini { alan: mesaj } biçimine çevirir', async () => {
    mockResponse(422, {
      detail: [
        { loc: ['body', 'email'], msg: 'Geçerli bir e-posta adresi giriniz.' },
        { loc: ['body', 'email'], msg: 'İkinci mesaj (yok sayılır)' },
        { loc: ['body', 'password'], msg: 'Çok kısa' },
        { loc: ['body', 'full_name'] },
        { loc: 'liste değil', msg: 'yok sayılır' },
      ],
    })
    const error = await catchError(api.post('/auth/register', {}))
    expect(error.message).toBe('Bazı alanlar geçersiz. Lütfen kontrol et.')
    expect(error.fieldErrors).toEqual({
      email: 'Geçerli bir e-posta adresi giriniz.',
      password: 'Çok kısa',
      full_name: 'Geçersiz değer',
    })
  })

  it('detail liste değilse alan hatası boş olur', async () => {
    mockResponse(422, { detail: 'metin' })
    const error = await catchError(api.post('/x', {}))
    expect(error.fieldErrors).toEqual({})
  })
})

describe('apiRequest: 429 ve Retry-After', () => {
  it('saniye cinsinden Retry-After okunur ve mesaja yazılır', async () => {
    mockResponse(429, { detail: 'Too many' }, { 'Retry-After': '75' })
    const error = await catchError(api.post('/auth/login', {}))
    expect(error.status).toBe(429)
    expect(error.retryAfter).toBe(75)
    expect(error.message).toBe('Çok fazla deneme yapıldı. 1 dk 15 sn sonra tekrar dene.')
  })

  it('tarih biçimindeki Retry-After kalan saniyeye çevrilir', async () => {
    vi.spyOn(Date, 'now').mockReturnValue(Date.parse('2026-12-08T12:00:00Z'))
    mockResponse(429, {}, { 'Retry-After': 'Tue, 08 Dec 2026 12:00:30 GMT' })
    const error = await catchError(api.post('/auth/login', {}))
    expect(error.retryAfter).toBe(30)
  })

  it.each([
    ['başlık yok', undefined],
    ['geçmiş tarih', 'Tue, 01 Dec 2026 12:00:00 GMT'],
    ['sıfır saniye', '0'],
    ['okunamayan değer', 'soon'],
  ])('%s → retryAfter null ve genel mesaj', async (_, value) => {
    mockResponse(429, {}, value === undefined ? {} : { 'Retry-After': value })
    const error = await catchError(api.post('/auth/login', {}))
    expect(error.retryAfter).toBeNull()
    expect(error.message).toBe('Çok fazla deneme yapıldı. Lütfen biraz bekleyip tekrar dene.')
  })
})

describe('formatWait', () => {
  it.each([
    [40, '40 sn'],
    [60, '1 dk'],
    [75, '1 dk 15 sn'],
    [3599, '59 dk 59 sn'],
    [3600, '1 sa'],
    [5400, '1 sa 30 dk'],
    [86370, '23 sa 59 dk'],
    [86400, '24 sa'],
  ])('%i saniye → "%s"', (seconds, text) => {
    expect(formatWait(seconds)).toBe(text)
  })
})
