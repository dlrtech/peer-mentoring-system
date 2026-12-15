// reviewRules.js testleri (Faz 5 puanlama, sorumlu: Berat).

import { describe, expect, it } from 'vitest'
import {
  canReview,
  formatRating,
  hasRating,
  noRatingText,
  minRatingLabel,
  passesMinRating,
  toReviewBody,
} from './reviewRules.js'

describe('gösterim', () => {
  it.each([
    [4.46, '4,5'],
    [4.83, '4,8'],
    [5, '5,0'],
    [3.04, '3,0'],
  ])('ortalama %s ekranda %s yazılır', (value, text) => {
    expect(formatRating(value)).toBe(text)
  })

  it.each([
    [null, 'Tümü'],
    [3, '3+'],
    [3.5, '3,5+'],
  ])('filtre seçeneği %s → %s', (value, label) => {
    expect(minRatingLabel(value)).toBe(label)
  })

  it('ortalama yalnızca en az bir değerlendirme varsa gösterilir', () => {
    expect(hasRating({ average_rating: 4.2, review_count: 3 })).toBe(true)
    expect(hasRating({ average_rating: null, review_count: 0 })).toBe(false)
    expect(hasRating({})).toBe(false)
  })
})

describe('ortalama yokken gösterilecek metin', () => {
  it('hiç değerlendirme yoksa "Henüz değerlendirme yok"', () => {
    expect(noRatingText({ average_rating: null, review_count: 0 })).toBe('Henüz değerlendirme yok')
    expect(noRatingText({})).toBe('Henüz değerlendirme yok')
  })

  it('3\'ten az değerlendirmede (ortalama null, sayı dolu) "Henüz yeterli değerlendirme yok"', () => {
    expect(noRatingText({ average_rating: null, review_count: 2 })).toBe(
      'Henüz yeterli değerlendirme yok',
    )
  })
})

describe('puan filtresi', () => {
  const mentor = (average) => ({ average_rating: average })

  it('filtre yokken puansız mentör de listelenir', () => {
    expect(passesMinRating(mentor(null), null)).toBe(true)
  })

  it('filtre seçiliyken puansız mentör gizlenir', () => {
    expect(passesMinRating(mentor(null), 3)).toBe(false)
  })

  it('backend yuvarlanmış ortalamaya uygular: ekranda görünen 4,5 değeri 4,5+ filtresinde çıkar', () => {
    expect(passesMinRating(mentor(4.5), 4.5)).toBe(true)
    expect(passesMinRating(mentor(4.4), 4.5)).toBe(false)
    expect(passesMinRating(mentor(4.4), 4)).toBe(true)
  })
})

describe('değerlendirilebilir mi', () => {
  const appointment = (overrides) => ({ my_role: 'mentee', my_rating: null, ...overrides })

  it.each([
    ['"review" var', { status: 'completed', allowed_actions: ['review'] }, true],
    ['"review" yok', { status: 'completed', allowed_actions: [] }, false],
    // Kural backend'de: liste gelmezse tamamlanmış randevuda da düğme yok.
    ['allowed_actions gelmedi', { status: 'completed' }, false],
    // Mentör hesabını kapatınca bitmiş onaylı randevu: yalnızca backend bilir.
    ['onaylı, "review" var', { status: 'approved', allowed_actions: ['review'] }, true],
    ['puanlanmış ("review" yanlışlıkla var)', { allowed_actions: ['review'], my_rating: 4 }, false],
    [
      'mentör gözünden',
      { status: 'completed', allowed_actions: ['review'], my_role: 'mentor' },
      false,
    ],
  ])('%s', (_, overrides, expected) => {
    expect(canReview(appointment(overrides))).toBe(expected)
  })
})

describe('istek gövdesi', () => {
  it.each([
    ['  Faydalıydı. ', 'Faydalıydı.'],
    ['   ', null],
    ['', null],
    [undefined, null],
  ])('yorum %j → %j', (comment, expected) => {
    expect(toReviewBody({ rating: 4, comment })).toEqual({ rating: 4, comment: expected })
  })
})
