// Uygunluk saati formu ve randevu kartı kuralları (sorumlu: Miraç). Saf fonksiyonlar; ayrı test edilir.
// Sunucu kuralları (sözleşme §20): bitiş başlangıçtan sonra, başlangıç gelecekte, çakışma yok.
// İlk ikisi gönderimden önce burada da denetlenir; çakışmayı yalnızca sunucu bilir.

import { formatRange, toTurkeyIso } from './turkeyTime.js'

// Formdaki { date, start, end } → alan hataları ({} ise geçerli).
export function validateSlotForm({ date, start, end }, now = Date.now()) {
  const errors = {}
  if (!date) errors.date = 'Bir gün seç.'
  if (!start) errors.start = 'Başlangıç saatini seç.'
  if (!end) errors.end = 'Bitiş saatini seç.'
  if (Object.keys(errors).length > 0) return errors
  if (end <= start) errors.end = 'Bitiş saati başlangıçtan sonra olmalı.'
  else if (Date.parse(toTurkeyIso(date, start)) <= now) {
    errors.start = 'Geçmiş bir saat seçilemez. Daha ileri bir zaman seç.'
  }
  return errors
}

export const toSlotBody = ({ date, start, end }) => ({
  starts_at: toTurkeyIso(date, start),
  ends_at: toTurkeyIso(date, end),
})

// Yalnızca başlangıcı gelecekte olan aralıklar listelenir (geçmiştekiler talep edilemez).
export const upcomingSlots = (slots, now = Date.now()) =>
  slots.filter((slot) => Date.parse(slot.starts_at) > now)

export const STATUS_LABELS = {
  pending: 'Onay bekliyor',
  approved: 'Onaylandı',
  rejected: 'Reddedildi',
  cancelled: 'İptal edildi',
  completed: 'Tamamlandı',
}

export const statusLabel = (status) => STATUS_LABELS[status] ?? status

// İşlem düğmeleri; `confirm` olanlar geri alınamaz olduğu için önce onay sorulur.
export const ACTION_UI = {
  approve: { label: 'Onayla', className: 'btn-primary', done: 'Talep onaylandı' },
  reject: {
    label: 'Reddet',
    className: 'btn-secondary',
    done: 'Talep reddedildi',
    confirm: { question: 'Bu talebi reddetmek istiyor musun?', yes: 'Evet, reddet' },
  },
  cancel: {
    label: 'Randevuyu iptal et',
    className: 'btn-secondary',
    done: 'Randevu iptal edildi',
    confirm: { question: 'Bu randevuyu iptal etmek istiyor musun?', yes: 'Evet, iptal et' },
  },
  complete: {
    label: 'Tamamlandı olarak işaretle',
    className: 'btn-primary',
    done: 'Randevu tamamlandı olarak işaretlendi',
  },
}

// Başarı mesajı: "Talep onaylandı: Deniz Kaya · 11 Aralık Cuma · 18:00 – 19:00. Öğrenciye bildirim gönderildi."
export function actionDoneMessage(action, appointment) {
  const when = formatRange(appointment.slot.starts_at, appointment.slot.ends_at)
  return `${ACTION_UI[action].done}: ${appointment.mentee.full_name} · ${when}. Öğrenciye bildirim gönderildi.`
}
