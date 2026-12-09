// Ortak API katmanı: tüm frontend modülleri backend'e bu dosya üzerinden istek atar.
// - Adres .env içindeki VITE_API_URL'den okunur.
// - İstek ve yanıt gövdeleri JSON'dur.
// - Token ekip kararı gereği yalnızca bellekte tutulur (localStorage kullanılmaz);
//   sayfa yenilenince kullanıcı tekrar giriş yapar.

const API_URL = (import.meta.env.VITE_API_URL ?? 'http://localhost:8000').replace(/\/+$/, '')

let accessToken = null
let unauthorizedHandler = null

export function setToken(token) {
  accessToken = token || null
}

export function getToken() {
  return accessToken
}

export function clearToken() {
  accessToken = null
}

// Oturumlu bir istek 401 aldığında çağrılacak fonksiyon (ör. çıkış yapıp /login'e yönlendirme).
export function setUnauthorizedHandler(handler) {
  unauthorizedHandler = typeof handler === 'function' ? handler : null
}

const DEFAULT_MESSAGES = {
  0: 'Sunucuya ulaşılamadı. Bağlantını kontrol edip tekrar dene.',
  400: 'İstek işlenemedi. Bilgileri kontrol edip tekrar dene.',
  401: 'Oturumun geçersiz veya süresi dolmuş. Lütfen tekrar giriş yap.',
  403: 'Hesabın henüz doğrulanmadı. Doğrulama tamamlanınca bu işlemi yapabilirsin.',
  404: 'Aradığın kayıt bulunamadı.',
  409: 'Bu kayıt zaten var.',
  422: 'Bazı alanlar geçersiz. Lütfen kontrol et.',
  429: 'Çok fazla deneme yapıldı. Lütfen biraz bekleyip tekrar dene.',
  500: 'Sunucuda bir hata oluştu. Lütfen daha sonra tekrar dene.',
}

// Token'sız istekte 401 = kullanıcı giriş yapmamış.
// Token'lı istekte 401 = oturum geçersiz veya süresi dolmuş.
// Not: /auth/login'deki yanlış parola (401) için "E-posta veya parola hatalı" mesajını
// Login sayfası kendisi gösterir; burada genel mesaj verilir.
const NOT_LOGGED_IN_MESSAGE = 'Bu sayfa için giriş yapmalısın.'

function defaultMessage(status, hadToken, retryAfter) {
  if (status === 401 && !hadToken) return NOT_LOGGED_IN_MESSAGE
  if (status === 429 && retryAfter)
    return `Çok fazla deneme yapıldı. ${formatWait(retryAfter)} sonra tekrar dene.`
  if (DEFAULT_MESSAGES[status]) return DEFAULT_MESSAGES[status]
  return status >= 500 ? DEFAULT_MESSAGES[500] : DEFAULT_MESSAGES[400]
}

// 40 → "40 sn", 75 → "1 dk 15 sn", 3600 → "1 sa"
// Bir saatten uzun süreler saniyesiz yazılır: 86370 → "23 sa 59 dk" (günlük gönderim sınırı).
export function formatWait(seconds) {
  if (seconds >= 3600) {
    const hours = Math.floor(seconds / 3600)
    const restMinutes = Math.floor((seconds % 3600) / 60)
    return restMinutes === 0 ? `${hours} sa` : `${hours} sa ${restMinutes} dk`
  }
  const minutes = Math.floor(seconds / 60)
  const rest = seconds % 60
  if (minutes === 0) return `${rest} sn`
  return rest === 0 ? `${minutes} dk` : `${minutes} dk ${rest} sn`
}

// 429 yanıtındaki Retry-After başlığı: saniye ("60") ya da tarih olabilir.
// Okunamazsa null döner. Not: Tarayıcı bu başlığı farklı origin'den ancak backend
// CORS ayarında expose_headers=["Retry-After"] varsa gösterir.
function parseRetryAfter(value) {
  if (!value) return null
  const seconds = Number(value)
  if (Number.isFinite(seconds)) return seconds > 0 ? Math.ceil(seconds) : null
  const date = Date.parse(value)
  if (Number.isNaN(date)) return null
  const diff = Math.ceil((date - Date.now()) / 1000)
  return diff > 0 ? diff : null
}

// FastAPI 422 yanıtında detail bir listedir: [{ loc: ['body', 'email'], msg: '...' }].
// Bunu { email: '...' } biçimine çevirir; sayfalar alan altında hata göstermek için kullanır.
function toFieldErrors(detail) {
  if (!Array.isArray(detail)) return {}
  const errors = {}
  for (const item of detail) {
    const field = Array.isArray(item?.loc) ? item.loc[item.loc.length - 1] : null
    if (typeof field === 'string' && !errors[field]) errors[field] = item.msg ?? 'Geçersiz değer'
  }
  return errors
}

// Backend hatası. Kullanıcıya gösterilecek Türkçe mesaj `message` içindedir;
// backend'in ham cevabı (`detail`) sadece sayfaya özel karar vermek için tutulur, ekrana basılmaz.
export class ApiError extends Error {
  constructor(status, detail, { hadToken = false, retryAfter = null } = {}) {
    super(defaultMessage(status, hadToken, retryAfter))
    this.name = 'ApiError'
    this.status = status
    this.detail = detail
    this.fieldErrors = toFieldErrors(detail)
    // 429'da kaç saniye beklenmesi gerektiği (bilinmiyorsa null)
    this.retryAfter = retryAfter
  }
}

async function readJson(response) {
  if (response.status === 204) return null
  const text = await response.text()
  if (!text) return null
  try {
    return JSON.parse(text)
  } catch {
    return null
  }
}

// Accept, gövde varsa Content-Type, token varsa Authorization başlıklarını ekler.
function buildHeaders(headers, hasBody) {
  const result = { Accept: 'application/json', ...headers }
  if (hasBody) result['Content-Type'] = 'application/json'
  if (accessToken) result.Authorization = `Bearer ${accessToken}`
  return result
}

// fetch'i çağırır; sunucuya hiç ulaşılamazsa status 0 ile ApiError fırlatır.
// İptal edilen istek (AbortError) olduğu gibi iletilir.
async function send(url, options) {
  try {
    return await fetch(url, options)
  } catch (error) {
    if (error?.name === 'AbortError') throw error
    throw new ApiError(0, null)
  }
}

// Başarısız yanıttan ApiError üretir; oturumlu istek 401 aldıysa oturum kapatma çağrılır.
function toApiError(response, data, hadToken) {
  if (response.status === 401 && hadToken) unauthorizedHandler?.()
  return new ApiError(response.status, data?.detail ?? null, {
    hadToken,
    retryAfter: parseRetryAfter(response.headers.get('Retry-After')),
  })
}

export async function apiRequest(path, { method = 'GET', body, headers = {}, signal } = {}) {
  const hasBody = body !== undefined
  const hadToken = Boolean(accessToken)
  const response = await send(`${API_URL}${path}`, {
    method,
    headers: buildHeaders(headers, hasBody),
    body: hasBody ? JSON.stringify(body) : undefined,
    signal,
  })

  const data = await readJson(response)
  if (!response.ok) throw toApiError(response, data, hadToken)
  return data
}

export const api = {
  get: (path, options) => apiRequest(path, { ...options, method: 'GET' }),
  post: (path, body, options) => apiRequest(path, { ...options, method: 'POST', body }),
  put: (path, body, options) => apiRequest(path, { ...options, method: 'PUT', body }),
  patch: (path, body, options) => apiRequest(path, { ...options, method: 'PATCH', body }),
  delete: (path, options) => apiRequest(path, { ...options, method: 'DELETE' }),
}
