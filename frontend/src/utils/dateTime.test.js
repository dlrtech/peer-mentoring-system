// dateTime.js testleri (sorumlu: Berat). Saatler, tarayıcının saat diliminden bağımsız olarak
// her zaman Türkiye saatiyle (UTC+3) gösterilmelidir.

import { describe, expect, it } from 'vitest'
import {
  dayKey,
  formatDateParts,
  formatDay,
  formatTime,
  formatTimeRange,
  groupSlotsByDay,
} from './dateTime.js'

describe('tarih biçimlendirme', () => {
  it('UTC saati Türkiye saatine çevirir, 24 saat biçiminde yazar', () => {
    expect(formatTime('2027-01-10T09:00:00Z')).toBe('12:00')
    expect(formatTime('2027-01-10T12:30:00Z')).toBe('15:30')
  })

  it('saat aralığını "12:00 – 13:00" biçiminde yazar', () => {
    expect(formatTimeRange('2027-01-10T09:00:00Z', '2027-01-10T10:00:00Z')).toBe('12:00 – 13:00')
  })

  it('günü Türkçe gün adıyla yazar', () => {
    expect(formatDay('2027-01-10T09:00:00Z')).toBe('10 Ocak Pazar')
  })

  it('UTC gece yarısına yakın saatlerde günü Türkiye saatine göre belirler', () => {
    // UTC 10 Ocak 22:30 = Türkiye 11 Ocak 01:30
    expect(dayKey('2027-01-10T22:30:00Z')).toBe('2027-01-11')
    expect(formatDay('2027-01-10T22:30:00Z')).toBe('11 Ocak Pazartesi')
    expect(dayKey('2027-01-10T20:59:00Z')).toBe('2027-01-10')
  })
})

describe('groupSlotsByDay', () => {
  it('slotları günlere ayırır ve sırayı korur', () => {
    const slots = [
      { id: 1, starts_at: '2027-01-10T07:00:00Z', ends_at: '2027-01-10T08:00:00Z' },
      { id: 2, starts_at: '2027-01-10T11:00:00Z', ends_at: '2027-01-10T12:00:00Z' },
      { id: 3, starts_at: '2027-01-12T06:00:00Z', ends_at: '2027-01-12T07:00:00Z' },
    ]
    const groups = groupSlotsByDay(slots)

    expect(groups.map((group) => group.key)).toEqual(['2027-01-10', '2027-01-12'])
    expect(groups[0].label).toBe('10 Ocak Pazar')
    expect(groups[0].slots.map((slot) => slot.id)).toEqual([1, 2])
    expect(groups[1].slots.map((slot) => slot.id)).toEqual([3])
  })

  it('boş listede boş dizi döner', () => {
    expect(groupSlotsByDay([])).toEqual([])
  })
})

describe('formatDateParts', () => {
  it('Türkiye saatine göre gün, kısa ay ve kısa gün adını verir', () => {
    // 2027-01-10T22:30Z Türkiye'de 11 Ocak Pazartesi 01:30
    expect(formatDateParts('2027-01-10T22:30:00Z')).toEqual({
      day: '11',
      month: 'Oca',
      weekday: 'Pzt',
    })
  })
})
