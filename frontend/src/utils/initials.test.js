import { describe, expect, it } from 'vitest'
import { avatarTone, initials } from './initials.js'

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

describe('avatarTone', () => {
  it.each([
    [2, 'accent'],
    [3, 'primary'],
    ['4', 'accent'],
  ])('%s → %s', (id, tone) => {
    expect(avatarTone(id)).toBe(tone)
  })
})
