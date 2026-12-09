// Mentor profili ekranının saf kuralları (sorumlu: Miraç).
// Ekrandan bağımsız oldukları için ayrı test edilir (mentorProfileRules.test.js).
// Sınırlar docs/api-contract.md §10–§12 ile aynıdır.

export const BIO_MAX = 500
export const DEPARTMENT_MIN = 2
export const DEPARTMENT_MAX = 100

// Hatalı alanlarda odağın gideceği sıra (formdaki sırayla aynı).
export const FIELD_ORDER = ['department', 'bio']

export const INVALID_FIELDS_MESSAGE = 'Bazı alanlar geçersiz. Lütfen kontrol et.'
export const PROFILE_EXISTS_LOAD_FAILED =
  'Zaten bir mentor profilin var ama yüklenemedi. Biraz sonra tekrar dene.'

// İstemci tarafı doğrulama. Hatalı alanlar için { alan: mesaj } döndürür; hata yoksa {}.
export function validateProfile({ bio, department }) {
  const errors = {}
  const cleanBio = bio.trim()
  const cleanDepartment = department.trim()
  if (!cleanBio) errors.bio = 'Kısa bir tanıtım yaz.'
  else if (cleanBio.length > BIO_MAX) errors.bio = `Tanıtım en fazla ${BIO_MAX} karakter olabilir.`
  if (cleanDepartment.length < DEPARTMENT_MIN)
    errors.department = `Bölüm adı en az ${DEPARTMENT_MIN} karakter olmalı.`
  else if (cleanDepartment.length > DEPARTMENT_MAX)
    errors.department = `Bölüm adı en fazla ${DEPARTMENT_MAX} karakter olabilir.`
  return errors
}

// Backend 422 alan adlarını Türkçe mesajlara çevirir (FastAPI mesajları İngilizcedir).
const SERVER_FIELD_MESSAGES = {
  department: `Bölüm adı ${DEPARTMENT_MIN}–${DEPARTMENT_MAX} karakter olmalı.`,
  bio: `Tanıtım 1–${BIO_MAX} karakter olmalı.`,
}

export function serverFieldErrors(error) {
  const errors = {}
  for (const field of Object.keys(error.fieldErrors ?? {})) {
    if (SERVER_FIELD_MESSAGES[field]) errors[field] = SERVER_FIELD_MESSAGES[field]
  }
  return errors
}

// PATCH /mentors/profile yalnız değişen alanları bekler. Değişiklik yoksa null.
export function changedFields(profile, values) {
  const changes = {}
  if (values.bio !== profile.bio) changes.bio = values.bio
  if (values.department !== profile.department) changes.department = values.department
  return Object.keys(changes).length > 0 ? changes : null
}

// Yanıttaki ders listesi eksikse boş liste kabul edilir.
export function normalizeProfile(profile) {
  return { ...profile, courses: profile.courses ?? [] }
}

const ADD_COURSE_MESSAGES = {
  409: 'Bu ders zaten profilinde ekli.',
  404: 'Seçilen ders bulunamadı. Listeyi yenileyip tekrar dene.',
}

// POST /mentors/courses hatası → kullanıcıya gösterilecek mesaj.
export function addCourseErrorMessage(error) {
  if (error.status === 422) {
    return error.fieldErrors?.letter_grade
      ? 'Geçersiz harf notu. Listeden bir not seç.'
      : 'Geçersiz ders seçimi. Listeden bir ders seç.'
  }
  return ADD_COURSE_MESSAGES[error.status] ?? error.message
}

// DELETE /mentors/courses/{id} hatası → mesaj. 404 ayrıca ele alınır (ders zaten yok).
export function removeCourseErrorMessage(error) {
  if (error.status === 422) return 'Geçersiz ders. Sayfayı yenileyip tekrar dene.'
  return error.message
}
