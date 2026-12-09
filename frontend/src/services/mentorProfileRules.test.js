// mentorProfileRules.js birim testleri (sorumlu: Miraç). Beyaz kutu: her kuralın her dalı.

import { describe, expect, it } from 'vitest'
import { ApiError } from './api.js'
import {
  addCourseErrorMessage,
  changedFields,
  normalizeProfile,
  removeCourseErrorMessage,
  serverFieldErrors,
  validateProfile,
} from './mentorProfileRules.js'

const PROFILE = { bio: 'Tanıtım', department: 'Yazılım' }

describe('validateProfile', () => {
  it.each([
    ['geçerli alt sınırlar', { department: 'ab', bio: 'x' }, {}],
    ['geçerli üst sınırlar', { department: 'd'.repeat(100), bio: 'b'.repeat(500) }, {}],
    [
      'boş alanlar',
      { department: '', bio: '' },
      { department: 'Bölüm adı en az 2 karakter olmalı.', bio: 'Kısa bir tanıtım yaz.' },
    ],
    [
      'kırpınca 1 karakter / yalnız boşluk',
      { department: ' a ', bio: '   ' },
      { department: 'Bölüm adı en az 2 karakter olmalı.', bio: 'Kısa bir tanıtım yaz.' },
    ],
    [
      'üst sınırın bir fazlası',
      { department: 'd'.repeat(101), bio: 'b'.repeat(501) },
      {
        department: 'Bölüm adı en fazla 100 karakter olabilir.',
        bio: 'Tanıtım en fazla 500 karakter olabilir.',
      },
    ],
  ])('%s', (_, values, expected) => {
    expect(validateProfile(values)).toEqual(expected)
  })
})

describe('serverFieldErrors', () => {
  it('bilinen alanları Türkçe mesaja çevirir, bilinmeyenleri atar', () => {
    const error = new ApiError(422, [
      { loc: ['body', 'bio'], msg: 'x' },
      { loc: ['body', 'department'], msg: 'y' },
      { loc: ['body', 'extra'], msg: 'z' },
    ])
    expect(serverFieldErrors(error)).toEqual({
      bio: 'Tanıtım 1–500 karakter olmalı.',
      department: 'Bölüm adı 2–100 karakter olmalı.',
    })
  })

  it('alan hatası yoksa boş nesne', () => {
    expect(serverFieldErrors({})).toEqual({})
  })
})

describe('changedFields', () => {
  it.each([
    ['hiçbiri değişmedi', PROFILE, null],
    ['yalnız bölüm', { ...PROFILE, department: 'Fizik' }, { department: 'Fizik' }],
    ['yalnız tanıtım', { ...PROFILE, bio: 'Yeni' }, { bio: 'Yeni' }],
    ['ikisi de', { bio: 'Yeni', department: 'Fizik' }, { bio: 'Yeni', department: 'Fizik' }],
  ])('%s', (_, values, expected) => {
    expect(changedFields(PROFILE, values)).toEqual(expected)
  })
})

describe('normalizeProfile', () => {
  it('ders listesi yoksa boş liste ekler, varsa korur', () => {
    expect(normalizeProfile({ id: 1 }).courses).toEqual([])
    expect(normalizeProfile({ id: 1, courses: [{ id: 2 }] }).courses).toEqual([{ id: 2 }])
  })
})

describe('addCourseErrorMessage', () => {
  it.each([
    [new ApiError(409, null), 'Bu ders zaten profilinde ekli.'],
    [new ApiError(404, null), 'Seçilen ders bulunamadı. Listeyi yenileyip tekrar dene.'],
    [
      new ApiError(422, [{ loc: ['body', 'letter_grade'], msg: 'x' }]),
      'Geçersiz harf notu. Listeden bir not seç.',
    ],
    [
      new ApiError(422, [{ loc: ['body', 'course_id'], msg: 'x' }]),
      'Geçersiz ders seçimi. Listeden bir ders seç.',
    ],
    [{ status: 422 }, 'Geçersiz ders seçimi. Listeden bir ders seç.'],
    [new ApiError(500, null), 'Sunucuda bir hata oluştu. Lütfen daha sonra tekrar dene.'],
  ])('%#: status %s', (error, message) => {
    expect(addCourseErrorMessage(error)).toBe(message)
  })
})

describe('removeCourseErrorMessage', () => {
  it('422 için kendi mesajı, diğerlerinde api.js mesajı', () => {
    expect(removeCourseErrorMessage(new ApiError(422, null))).toBe(
      'Geçersiz ders. Sayfayı yenileyip tekrar dene.',
    )
    expect(removeCourseErrorMessage(new ApiError(0, null))).toBe(
      'Sunucuya ulaşılamadı. Bağlantını kontrol edip tekrar dene.',
    )
  })
})
