// Mentör profili, ders listesi ve mentör arama istekleri (sorumlu: Miraç).
// Tüm istekler Berat'ın ortak api.js katmanından geçer; token ve hata mesajları orada yönetilir.
//
// Örnek veri modu: backend hazır olmadan ekranları denemek için
// frontend/.env içine VITE_USE_MOCK=true yazılır. Gerçek API için satır silinir veya false yapılır.
// Örnek veriler docs/api-contract.md'deki JSON örnekleriyle aynı alan adlarını kullanır.

import { api, ApiError } from './api.js'
import { passesMinRating } from './reviewRules.js'

const USE_MOCK = import.meta.env.VITE_USE_MOCK === 'true'

// Sözleşmedeki harf notları (docs/api-contract.md §12). Not girmek isteğe bağlıdır.
export const LETTER_GRADES = ['AA', 'BA', 'BB', 'CB', 'CC']

// --- Gerçek API ---

const realApi = {
  getMyProfile: () => api.get('/mentors/profile'),
  createProfile: ({ bio, department }) => api.post('/mentors/profile', { bio, department }),
  updateProfile: (changes) => api.patch('/mentors/profile', changes),
  getCourses: () => api.get('/courses'),
  // Harf notu isteğe bağlıdır; seçilmediyse alan hiç gönderilmez (backend null kabul eder).
  addCourse: (courseId, letterGrade) =>
    api.post(
      '/mentors/courses',
      letterGrade ? { course_id: courseId, letter_grade: letterGrade } : { course_id: courseId },
    ),
  removeCourse: (courseId) => api.delete(`/mentors/courses/${courseId}`),
  // min_rating (Faz 5): yalnızca filtre seçiliyse gönderilir; süzme backend'de yapılır.
  searchMentors: (courseName, { minRating = null, ...options } = {}) => {
    const rating = minRating === null ? '' : `&min_rating=${encodeURIComponent(minRating)}`
    return api.get(
      `/mentors/search?course_name=${encodeURIComponent(courseName)}${rating}`,
      options,
    )
  },
}

// --- Örnek veri (yalnızca VITE_USE_MOCK=true iken) ---

const MOCK_USER_ID = 1

const mockCourses = [
  { id: 1, code: 'BYM105', name: 'Matematik I', description: null },
  { id: 2, code: 'BYM224', name: 'Veri Yapıları ve Algoritmalar', description: null },
  { id: 3, code: 'BYM302', name: 'Algoritma Analizi', description: null },
  { id: 4, code: 'BYM301', name: 'Veritabanı Yönetimi', description: null },
  { id: 5, code: 'BYM216', name: 'Nesne Yönelimli Programlama', description: null },
  // Sözleşme gereği ders adı benzersiz değildir; aynı isimli iki ders kodlarıyla ayrılır.
  { id: 6, code: 'BYM222', name: 'Görüntü İşleme', description: null },
  { id: 7, code: 'BYM452', name: 'Görüntü İşleme', description: null },
]

// Başka öğrencilerin profilleri (aramada görünür).
const mockOtherMentors = [
  {
    mentor_id: 2,
    full_name: 'Zeynep Arslan',
    department: 'Yazılım Mühendisliği',
    bio: 'Matematik ve algoritma dersi verebilirim.',
    // Faz 5 puanlama (#66): 0,5 adımına yuvarlanmış ortalama (4,0 / 4,5 / 5,0) ve sayı; 3'ten az
    // değerlendirmede ortalama null olur (sayı dolu olabilir).
    average_rating: 4.5,
    review_count: 13,
    courses: [
      { id: 1, code: 'BYM105', name: 'Matematik I' },
      { id: 3, code: 'BYM302', name: 'Algoritma Analizi' },
    ],
  },
  {
    mentor_id: 3,
    full_name: 'Can Demir',
    department: 'Bilgisayar Mühendisliği',
    bio: 'Veri yapıları ve OOP konularında yardımcı olurum.',
    average_rating: 5.0,
    review_count: 23,
    courses: [
      { id: 2, code: 'BYM224', name: 'Veri Yapıları ve Algoritmalar' },
      { id: 5, code: 'BYM216', name: 'Nesne Yönelimli Programlama' },
      { id: 6, code: 'BYM222', name: 'Görüntü İşleme' },
    ],
  },
  {
    mentor_id: 4,
    full_name: 'Elif Kaya',
    department: 'Elektrik-Elektronik Mühendisliği',
    bio: 'Matematik I için soru çözebiliriz.',
    average_rating: null, // henüz değerlendirme yok
    review_count: 0,
    courses: [{ id: 1, code: 'BYM105', name: 'Matematik I' }],
  },
]

// Giriş yapan öğrencinin profili; başlangıçta yok (404 ekranını denemek için).
let mockMyProfile = null
let mockNextId = 10

const delay = (ms = 300) => new Promise((resolve) => setTimeout(resolve, ms))
const copy = (value) => structuredClone(value)

const mockApi = {
  async getMyProfile() {
    await delay()
    if (!mockMyProfile) throw new ApiError(404, 'Mentör profili bulunamadı', { hadToken: true })
    return copy(mockMyProfile)
  },
  async createProfile({ bio, department }) {
    await delay()
    if (mockMyProfile) throw new ApiError(409, 'Profil zaten var', { hadToken: true })
    mockMyProfile = {
      id: 1,
      user_id: MOCK_USER_ID,
      bio: bio.trim(),
      department: department.trim(),
      courses: [],
    }
    return copy(mockMyProfile)
  },
  async updateProfile(changes) {
    await delay()
    if (!mockMyProfile) throw new ApiError(404, 'Mentör profili bulunamadı', { hadToken: true })
    // Sözleşme: en az bir alan gönderilmeli; yalnız gönderilen alanlar değişir.
    if (changes.bio === undefined && changes.department === undefined) {
      throw new ApiError(422, [{ loc: ['body'], msg: 'En az bir alan göndermelisiniz.' }])
    }
    for (const field of ['bio', 'department']) {
      if (changes[field] !== undefined) mockMyProfile[field] = changes[field].trim()
    }
    return copy(mockMyProfile)
  },
  async getCourses() {
    await delay()
    return copy(mockCourses)
  },
  async addCourse(courseId, letterGrade) {
    await delay()
    if (!mockMyProfile) throw new ApiError(404, 'Mentör profili bulunamadı', { hadToken: true })
    const course = mockCourses.find((item) => item.id === courseId)
    if (!course) throw new ApiError(404, 'Ders bulunamadı', { hadToken: true })
    if (mockMyProfile.courses.some((item) => item.id === courseId)) {
      throw new ApiError(409, 'Ders zaten ekli', { hadToken: true })
    }
    const grade = letterGrade ?? null
    if (grade !== null && !LETTER_GRADES.includes(grade)) {
      throw new ApiError(422, [{ loc: ['body', 'letter_grade'], msg: 'Geçersiz harf notu' }])
    }
    mockMyProfile.courses.push({
      id: course.id,
      code: course.code,
      name: course.name,
      letter_grade: grade,
    })
    return {
      id: mockNextId++,
      mentor_id: mockMyProfile.id,
      course_id: courseId,
      letter_grade: grade,
    }
  },
  async removeCourse(courseId) {
    await delay()
    if (!mockMyProfile) throw new ApiError(404, 'Mentör profili bulunamadı', { hadToken: true })
    const index = mockMyProfile.courses.findIndex((item) => item.id === courseId)
    if (index === -1) throw new ApiError(404, 'Ders profilde yok', { hadToken: true })
    mockMyProfile.courses.splice(index, 1)
    return null // 204 No Content
  },
  async searchMentors(courseName, { minRating = null } = {}) {
    await delay()
    const query = courseName.trim().toLocaleLowerCase('tr')
    // Kendi profili sözleşme gereği aramada çıkmaz; bu yüzden mockMyProfile eklenmez.
    return copy(
      mockOtherMentors.filter(
        (mentor) =>
          mentor.courses.some((course) => course.name.toLocaleLowerCase('tr').includes(query)) &&
          passesMinRating(mentor, minRating),
      ),
    )
  },
}

const source = USE_MOCK ? mockApi : realApi

// Ders adları benzersiz olmadığı için (api-contract.md) ekranda kod + ad birlikte gösterilir.
// Örn. "BYM222 · Görüntü İşleme". Kod yoksa yalnızca ad.
export function courseLabel(course) {
  if (!course) return 'Ders'
  return course.code ? `${course.code} · ${course.name}` : course.name
}

export const isMockMode = USE_MOCK

// GET /mentors/profile — giriş yapan öğrencinin profili. Profil yoksa ApiError(404).
export const getMyProfile = () => source.getMyProfile()

// POST /mentors/profile — { bio, department }
export const createProfile = (data) => source.createProfile(data)

// PATCH /mentors/profile — yalnız değişen alanlar: { bio?, department? } (en az biri)
export const updateProfile = (changes) => source.updateProfile(changes)

// GET /courses — ortak ders listesi
export const getCourses = () => source.getCourses()

// POST /mentors/courses — { course_id, letter_grade? }
export const addCourse = (courseId, letterGrade) => source.addCourse(courseId, letterGrade)

// DELETE /mentors/courses/{course_id} — 204, gövde yok. Profilde yoksa ApiError(404).
export const removeCourse = (courseId) => source.removeCourse(courseId)

// GET /mentors/search?course_name=...&min_rating=... — sonuç yoksa []
// options: { signal?, minRating? } — minRating null ise filtre gönderilmez. Filtre seçiliyken
// puansız mentörler dönmez; eşik, yanıttaki 0,5 adımlarıyla yuvarlanmış ortalamaya uygulanır (Hilal ve Yusuf, #66).
export const searchMentors = (courseName, options) => source.searchMentors(courseName, options)
