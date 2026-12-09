// turkeyTime.js testleri (sorumlu: Miraç): ekranda her zaman Türkiye saati, istekte +03:00.

import { describe, expect, it } from 'vitest'
import {
  dayKey,
  formatDay,
  formatRange,
  formatTime,
  todayKey,
  tomorrowKey,
  toTurkeyIso,
} from './turkeyTime.js'

describe('turkeyTime', () => {
  it('UTC tarih Türkiye saatine çevrilir (tarayıcının saat diliminden bağımsız)', () => {
    expect(formatTime('2027-01-10T06:00:00Z')).toBe('09:00')
    expect(formatDay('2027-01-10T06:00:00Z')).toBe('10 Ocak Pazar')
  })

  it('gece yarısını geçen UTC saat Türkiye gününe göre gruplanır', () => {
    // 22:30 UTC = ertesi gün 01:30 Türkiye saati
    expect(dayKey('2027-01-10T22:30:00Z')).toBe('2027-01-11')
    expect(formatRange('2027-01-10T22:30:00Z', '2027-01-10T23:30:00Z')).toBe(
      '11 Ocak Pazartesi · 01:30 – 02:30',
    )
  })

  it('formdaki gün ve saat +03:00 ile ISO metnine çevrilir; aynı anı gösterir', () => {
    const value = toTurkeyIso('2027-01-10', '09:00')
    expect(value).toBe('2027-01-10T09:00:00+03:00')
    expect(new Date(value).toISOString()).toBe('2027-01-10T06:00:00.000Z')
    expect(formatTime(value)).toBe('09:00')
  })

  it('bugün ve yarın Türkiye gününe göre hesaplanır', () => {
    const now = Date.parse('2027-01-10T21:30:00Z') // Türkiye'de 11 Ocak 00:30
    expect(todayKey(now)).toBe('2027-01-11')
    expect(tomorrowKey(now)).toBe('2027-01-12')
    expect(todayKey()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
    expect(tomorrowKey()).toMatch(/^\d{4}-\d{2}-\d{2}$/)
  })
})
