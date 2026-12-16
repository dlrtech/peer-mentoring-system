// Yorum listesindeki ay etiketi (Faz 5, sorumlu: Berat). Ayrı dosyada: bileşen dosyası yalnızca
// bileşen dışa aktarırsa Vite hızlı yenilemesi (fast refresh) güvenilir çalışır.

const reviewMonth = new Intl.DateTimeFormat('tr-TR', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
})

// "2026-12" → "Aralık 2026". Eski biçimde tam zaman damgası gelirse de ay olarak gösterilir.
export function formatReviewMonth(value) {
  if (value == null) return '' // new Date(null) 1970'i geçerli sayar
  const match = /^(\d{4})-(\d{2})$/.exec(value ?? '')
  const date = match
    ? new Date(Date.UTC(Number(match[1]), Number(match[2]) - 1, 1))
    : new Date(value)
  return Number.isNaN(date.getTime()) ? '' : reviewMonth.format(date)
}
