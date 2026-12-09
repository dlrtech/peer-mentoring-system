// Kayıt, giriş ve oturumdaki kullanıcı istekleri (sorumlu: Berat).
// Tüm istekler ortak api.js katmanından geçer; token bellekte tutulur.
//
// Örnek veri modu: frontend/.env içine VITE_USE_MOCK=true yazılırsa backend olmadan çalışır.
// Örnek hesaplar (yalnızca örnek veri modunda, gerçek parola değildir):
//   dogrulanmis@ornek.edu.tr / OrnekParola123  → doğrulanmış hesap
//   yeni@ornek.edu.tr        / OrnekParola123  → doğrulanmamış hesap
// Örnek veri modunda doğrulama bağlantısı, backend'in console moduna benzer şekilde
// tarayıcı konsoluna yazılır.

import { api, ApiError, clearToken, setToken } from './api.js'

const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true'

// --- Gerçek API ---

const realApi = {
  // POST /auth/register → 201 { id, full_name, email, is_verified }
  register: ({ fullName, email, password }) =>
    api.post('/auth/register', { full_name: fullName, email, password }),

  // POST /auth/login → 200 { access_token, token_type }
  login: ({ email, password }) => api.post('/auth/login', { email, password }),

  // GET /auth/me → 200 { id, full_name, email, is_verified }
  // Not: Bu uç ekip sözleşmesinde henüz yok; Dilara'dan istendi.
  getMe: () => api.get('/auth/me'),

  // POST /auth/verify-email { token } → 200 { id, full_name, email, is_verified: true }
  // 400: token yanlış, süresi dolmuş veya daha önce kullanılmış
  verifyEmail: (token) => api.post('/auth/verify-email', { token }),

  // POST /auth/resend-verification (giriş gerekir, gövde yok) → 200 { detail }
  // 409: zaten doğrulanmış, 429: beklemek gerekiyor (Retry-After)
  resendVerification: () => api.post('/auth/resend-verification'),
}

// --- Örnek veri (yalnızca VITE_USE_MOCK=true iken) ---

const mockUsers = [
  {
    id: 1,
    full_name: 'Ayşe Yılmaz',
    email: 'dogrulanmis@ornek.edu.tr',
    password: 'OrnekParola123',
    is_verified: true,
  },
  {
    id: 2,
    full_name: 'Mehmet Kaya',
    email: 'yeni@ornek.edu.tr',
    password: 'OrnekParola123',
    is_verified: false,
  },
]
let mockCurrentUserId = null
const mockTokens = new Map() // token → kullanıcı id (tek kullanımlık)
const mockLastSent = new Map() // kullanıcı id → son gönderim zamanı (ms)
const MOCK_RESEND_WAIT_SECONDS = 60
const delay = (ms = 300) => new Promise((resolve) => setTimeout(resolve, ms))
const publicUser = ({ id, full_name, email, is_verified }) => ({
  id,
  full_name,
  email,
  is_verified,
})

function mockSendVerification(user) {
  // Yeni token öncekileri geçersiz kılar (backend ile aynı kural).
  for (const [token, userId] of mockTokens) if (userId === user.id) mockTokens.delete(token)
  const token = `ornek-dogrulama-${user.id}-${Date.now()}`
  mockTokens.set(token, user.id)
  mockLastSent.set(user.id, Date.now())
  console.info(
    `[Örnek veri modu] ${user.email} için doğrulama bağlantısı: ` +
      `${window.location.origin}/verify-email?token=${token}`,
  )
}

const mockApi = {
  async register({ fullName, email, password }) {
    await delay()
    const normalized = email.trim().toLowerCase()
    if (mockUsers.some((user) => user.email === normalized)) {
      throw new ApiError(409, 'Bu e-posta adresi zaten kayıtlı.')
    }
    const user = {
      id: mockUsers.length + 1,
      full_name: fullName.trim(),
      email: normalized,
      password,
      is_verified: false,
    }
    mockUsers.push(user)
    mockSendVerification(user)
    return publicUser(user)
  },
  async login({ email, password }) {
    await delay()
    const user = mockUsers.find((item) => item.email === email.trim().toLowerCase())
    if (!user || user.password !== password) throw new ApiError(401, 'E-posta veya parola hatalı.')
    mockCurrentUserId = user.id
    return { access_token: `mock-token-${user.id}`, token_type: 'bearer' }
  },
  async getMe() {
    await delay(100)
    const user = mockUsers.find((item) => item.id === mockCurrentUserId)
    if (!user) throw new ApiError(401, 'Not authenticated', { hadToken: true })
    return publicUser(user)
  },
  async verifyEmail(token) {
    await delay()
    const user = mockUsers.find((item) => item.id === mockTokens.get(token))
    if (!user) throw new ApiError(400, 'Doğrulama bağlantısı geçersiz veya süresi dolmuş.')
    mockTokens.delete(token)
    user.is_verified = true
    return publicUser(user)
  },
  async resendVerification() {
    await delay()
    const user = mockUsers.find((item) => item.id === mockCurrentUserId)
    if (!user) throw new ApiError(401, 'Not authenticated', { hadToken: true })
    if (user.is_verified) throw new ApiError(409, 'E-posta adresi zaten doğrulanmış.')
    const elapsed = (Date.now() - (mockLastSent.get(user.id) ?? 0)) / 1000
    if (elapsed < MOCK_RESEND_WAIT_SECONDS) {
      throw new ApiError(429, 'Yeni doğrulama e-postası istemeden önce lütfen bekleyin.', {
        retryAfter: Math.ceil(MOCK_RESEND_WAIT_SECONDS - elapsed),
      })
    }
    mockSendVerification(user)
    return { detail: 'Doğrulama e-postası gönderildi.' }
  },
}

const source = USE_MOCK ? mockApi : realApi

export const isMockMode = USE_MOCK

export function register(data) {
  return source.register(data)
}

// Giriş başarılıysa token'ı belleğe yazar ve kullanıcı bilgisini döndürür.
export async function login({ email, password }) {
  const { access_token: token } = await source.login({ email: email.trim(), password })
  setToken(token)
  try {
    return await source.getMe()
  } catch (error) {
    // /auth/me henüz yoksa (404/405) girişi bozmayalım; bildiğimiz kadarını döndürelim.
    if (error instanceof ApiError && (error.status === 404 || error.status === 405)) {
      return { email: email.trim().toLowerCase(), full_name: null, is_verified: null }
    }
    clearToken()
    throw error
  }
}

// Oturumdaki kullanıcının güncel bilgisi (ör. doğrulama sonrası is_verified'ı yenilemek için).
export function getCurrentUser() {
  return source.getMe()
}

export function verifyEmail(token) {
  return source.verifyEmail(token)
}

export function resendVerification() {
  return source.resendVerification()
}

export function logout() {
  clearToken()
  if (USE_MOCK) mockCurrentUserId = null
}
