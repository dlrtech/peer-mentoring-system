// notificationFormat.js testleri (sorumlu: Miraç): tür etiketi, göreli zaman, sayaç metni.

import { describe, expect, it } from 'vitest'
import { fullDateTime, relativeTime, typeLabel, unreadBadgeText } from './notificationFormat.js'

const NOW = Date.parse('2026-12-10T12:00:00Z')
const ago = (ms) => new Date(NOW - ms).toISOString()
const MIN = 60 * 1000
const HOUR = 60 * MIN
const DAY = 24 * HOUR

describe('typeLabel', () => {
  it.each([
    ['appointment_requested', 'Randevu talebi'],
    ['appointment_approved', 'Randevu onaylandı'],
    ['appointment_rejected', 'Randevu reddedildi'],
    ['appointment_cancelled', 'Randevu iptal edildi'],
    ['appointment_completed', 'Randevu tamamlandı'],
    ['new_message', 'Yeni mesaj'],
    ['gelecekte_eklenen_tur', 'Bildirim'],
    [undefined, 'Bildirim'],
  ])('%s → %s', (type, label) => {
    expect(typeLabel(type)).toBe(label)
  })
})

describe('relativeTime (sınır değerleri)', () => {
  it.each([
    [0, 'az önce'],
    [59 * 1000, 'az önce'],
    [-5 * MIN, 'az önce'], // sunucu saati biraz ileride
    [MIN, '1 dk önce'],
    [59 * MIN + 59 * 1000, '59 dk önce'],
    [HOUR, '1 sa önce'],
    [23 * HOUR + 59 * MIN, '23 sa önce'],
    [DAY, '1 gün önce'],
    [7 * DAY - 1, '6 gün önce'],
  ])('%i ms önce → "%s"', (ms, text) => {
    expect(relativeTime(ago(ms), NOW)).toBe(text)
  })

  it('bir hafta ve daha eskisi tarih olarak yazılır', () => {
    expect(relativeTime('2026-12-03T12:00:00Z', NOW)).toBe('3 Aralık 2026')
    expect(relativeTime('2025-06-15T12:00:00Z', NOW)).toBe('15 Haziran 2025')
  })

  it('okunamayan tarih boş metin verir', () => {
    expect(relativeTime('tarih değil', NOW)).toBe('')
    expect(relativeTime(undefined, NOW)).toBe('')
  })

  it('now verilmezse şimdiki zamanı kullanır', () => {
    expect(relativeTime(new Date().toISOString())).toBe('az önce')
  })
})

describe('fullDateTime', () => {
  it('Türkçe uzun tarih ve saat', () => {
    expect(fullDateTime('2026-12-10T12:00:00Z')).toMatch(/^10 Aralık 2026 \d{2}:00$/)
  })

  it('okunamayan tarih boş metin verir', () => {
    expect(fullDateTime('???')).toBe('')
  })
})

describe('unreadBadgeText', () => {
  it.each([
    [0, null],
    [-1, null],
    [undefined, null],
    [1.5, null],
    [1, '1'],
    [99, '99'],
    [100, '99+'],
    [2500, '99+'],
  ])('%s → %s', (count, text) => {
    expect(unreadBadgeText(count)).toBe(text)
  })
})
