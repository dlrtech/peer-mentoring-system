// Hesap yönetimi istekleri (Faz 5, sorumlu: Dilara).
// Örnek veri modu (VITE_USE_MOCK) bu uçları kapsamaz; gerçek backend gerekir.

import { api } from './api.js'

// PATCH /auth/me { full_name } → 200 { id, full_name, email, is_verified }
export function updateProfile(fullName) {
  return api.patch('/auth/me', { full_name: fullName })
}

// POST /auth/change-password → 200 { detail }
// 400: mevcut parola yanlış, 409: yeni parola eskisiyle aynı, 429: çok fazla deneme
export function changePassword({ currentPassword, newPassword }) {
  return api.post('/auth/change-password', {
    current_password: currentPassword,
    new_password: newPassword,
  })
}

// POST /auth/delete-account { password } → 200 { detail }
// 400: parola yanlış, 429: çok fazla deneme
export function deleteAccount(password) {
  return api.post('/auth/delete-account', { password })
}
