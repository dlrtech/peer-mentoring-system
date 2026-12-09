// Bildirimlerin ekrandaki biçimi (sorumlu: Miraç). Saf fonksiyonlar; ayrı test edilir.

const TYPE_LABELS = {
  appointment_requested: 'Randevu talebi',
  appointment_approved: 'Randevu onaylandı',
  appointment_rejected: 'Randevu reddedildi',
  appointment_cancelled: 'Randevu iptal edildi',
  appointment_completed: 'Randevu tamamlandı',
  new_message: 'Yeni mesaj',
}

// Sözleşmedeki altı türün Türkçe etiketi; bilinmeyen tür (ileride eklenen) için genel etiket.
export function typeLabel(type) {
  return TYPE_LABELS[type] ?? 'Bildirim'
}

const MINUTE = 60 * 1000
const HOUR = 60 * MINUTE
const DAY = 24 * HOUR

// "az önce", "5 dk önce", "3 sa önce", "2 gün önce"; bir haftadan eskiyse tarih ("3 Aralık 2026").
// Sunucu saati biraz ilerideyse (negatif fark) de "az önce" yazılır.
export function relativeTime(iso, now = Date.now()) {
  const time = Date.parse(iso)
  if (Number.isNaN(time)) return ''
  const diff = now - time
  if (diff < MINUTE) return 'az önce'
  if (diff < HOUR) return `${Math.floor(diff / MINUTE)} dk önce`
  if (diff < DAY) return `${Math.floor(diff / HOUR)} sa önce`
  if (diff < 7 * DAY) return `${Math.floor(diff / DAY)} gün önce`
  return new Date(time).toLocaleDateString('tr-TR', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  })
}

// Fareyle üzerine gelince görünen tam tarih: "10 Aralık 2026 14:00"
export function fullDateTime(iso) {
  const time = Date.parse(iso)
  if (Number.isNaN(time)) return ''
  return new Date(time).toLocaleString('tr-TR', { dateStyle: 'long', timeStyle: 'short' })
}

// Menüdeki sayaç: 0 → gösterilmez (null), 1-99 → sayı, 100 ve üstü → "99+".
export function unreadBadgeText(count) {
  if (!Number.isInteger(count) || count <= 0) return null
  return count > 99 ? '99+' : String(count)
}
