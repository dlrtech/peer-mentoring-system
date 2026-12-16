import { describe, expect, it } from 'vitest'
import { formatReviewMonth } from './reviewMonth.js'

describe('formatReviewMonth', () => {
  it.each([
    ['2026-12', 'Aralık 2026'],
    ['2026-01', 'Ocak 2026'],
  ])('"%s" ay etiketi olarak "%s" yazılır', (value, text) => {
    expect(formatReviewMonth(value)).toBe(text)
  })

  it('eski biçimde tam zaman damgası gelirse de ay olarak gösterilir (UTC)', () => {
    expect(formatReviewMonth('2026-11-30T22:30:00Z')).toBe('Kasım 2026')
  })

  it.each([[null], [undefined], ['bozuk']])('geçersiz değer (%s) boş metin verir', (value) => {
    expect(formatReviewMonth(value)).toBe('')
  })
})
