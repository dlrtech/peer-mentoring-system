import { describe, expect, it } from 'vitest'
import { initials } from './initials.js'

describe('initials', () => {
  it.each([
    ['Ayşe Yılmaz', undefined, 'AY'],
    ['  mehmet   ali   kaya ', undefined, 'MK'],
    ['ilker', undefined, 'İ'],
    ['', 'zeynep@ornek.edu.tr', 'Z'],
    [null, null, '?'],
  ])('%s / %s → %s', (name, email, expected) => {
    expect(initials(name, email)).toBe(expected)
  })
})
