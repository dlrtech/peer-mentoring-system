// slotRules.js testleri (sorumlu: Miraç): uygunluk saati formu ve randevu kartı kuralları.

import { describe, expect, it } from 'vitest'
import {
  ACTION_UI,
  actionDoneMessage,
  statusLabel,
  toSlotBody,
  upcomingSlots,
  validateSlotForm,
} from './slotRules.js'

// 10 Ocak 2027 12:00 Türkiye saati
const NOW = Date.parse('2027-01-10T09:00:00Z')

describe('validateSlotForm', () => {
  it('geçerli form → hata yok', () => {
    expect(validateSlotForm({ date: '2027-01-11', start: '09:00', end: '10:00' }, NOW)).toEqual({})
  })

  it('boş alanların her biri ayrı mesaj verir; sıra/geçmiş kontrolü yapılmaz', () => {
    expect(validateSlotForm({ date: '', start: '', end: '' }, NOW)).toEqual({
      date: 'Bir gün seç.',
      start: 'Başlangıç saatini seç.',
      end: 'Bitiş saatini seç.',
    })
    expect(validateSlotForm({ date: '2027-01-11', start: '10:00', end: '' }, NOW)).toEqual({
      end: 'Bitiş saatini seç.',
    })
  })

  it.each([
    ['10:00', '10:00'],
    ['10:00', '09:59'],
  ])('bitiş başlangıçtan sonra değil (%s – %s) → hata', (start, end) => {
    expect(validateSlotForm({ date: '2027-01-11', start, end }, NOW)).toEqual({
      end: 'Bitiş saati başlangıçtan sonra olmalı.',
    })
  })

  it('bir dakikalık aralık geçerlidir (sınır)', () => {
    expect(validateSlotForm({ date: '2027-01-11', start: '10:00', end: '10:01' }, NOW)).toEqual({})
  })

  it('başlangıç şimdi veya geçmişte → hata; bir dakika sonrası geçerli (Türkiye saatiyle)', () => {
    const past = 'Geçmiş bir saat seçilemez. Daha ileri bir zaman seç.'
    expect(validateSlotForm({ date: '2027-01-10', start: '12:00', end: '13:00' }, NOW)).toEqual({
      start: past,
    })
    expect(validateSlotForm({ date: '2027-01-09', start: '20:00', end: '21:00' }, NOW)).toEqual({
      start: past,
    })
    expect(validateSlotForm({ date: '2027-01-10', start: '12:01', end: '13:00' }, NOW)).toEqual({})
  })

  it('now verilmezse şimdiki zaman kullanılır', () => {
    expect(
      validateSlotForm({ date: '2000-01-01', start: '09:00', end: '10:00' }).start,
    ).toBeTruthy()
  })
})

describe('yardımcılar', () => {
  it('toSlotBody: +03:00 ile istek gövdesi', () => {
    expect(toSlotBody({ date: '2027-01-11', start: '09:00', end: '10:30' })).toEqual({
      starts_at: '2027-01-11T09:00:00+03:00',
      ends_at: '2027-01-11T10:30:00+03:00',
    })
  })

  it('upcomingSlots: yalnız başlangıcı gelecekte olanlar', () => {
    const slots = [
      { id: 1, starts_at: '2027-01-10T08:00:00Z' },
      { id: 2, starts_at: '2027-01-10T09:00:00Z' },
      { id: 3, starts_at: '2027-01-10T09:00:01Z' },
    ]
    expect(upcomingSlots(slots, NOW).map((slot) => slot.id)).toEqual([3])
    expect(upcomingSlots([{ id: 9, starts_at: '2999-01-01T00:00:00Z' }])).toHaveLength(1)
  })

  it.each([
    ['pending', 'Onay bekliyor'],
    ['approved', 'Onaylandı'],
    ['rejected', 'Reddedildi'],
    ['cancelled', 'İptal edildi'],
    ['completed', 'Tamamlandı'],
    ['bilinmeyen', 'bilinmeyen'],
  ])('statusLabel(%s) → %s', (status, label) => {
    expect(statusLabel(status)).toBe(label)
  })

  it('yalnız geri alınamaz işlemler onay ister', () => {
    expect(Object.keys(ACTION_UI).filter((action) => ACTION_UI[action].confirm)).toEqual([
      'reject',
      'cancel',
    ])
  })

  it('actionDoneMessage: işlem, öğrenci ve Türkiye saatiyle zaman', () => {
    const appointment = {
      mentee: { full_name: 'Deniz Kaya' },
      slot: { starts_at: '2027-01-11T15:00:00Z', ends_at: '2027-01-11T16:00:00Z' },
    }
    expect(actionDoneMessage('approve', appointment)).toBe(
      'Talep onaylandı: Deniz Kaya · 11 Ocak Pazartesi · 18:00 – 19:00. Öğrenciye bildirim gönderildi.',
    )
    expect(actionDoneMessage('complete', appointment)).toMatch(
      /^Randevu tamamlandı olarak işaretlendi: Deniz Kaya/,
    )
  })
})
