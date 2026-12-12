// Ana sayfa randevu özeti (sorumlu: Berat). Liste starts_at'e göre artan gelir (§18).
//   next     → başlamamış ilk onaylı randevu
//   toAnswer → mentör olarak yanıtlanmayı bekleyen talepler
//   waiting  → öğrenci olarak gönderilmiş, onay bekleyen talepler

// Sayfalı listeyi has_more bitene kadar toplar (en fazla maxPages sayfa).
// Liste starts_at'e göre artan gelir ve geçmişte kalmış açık randevuları da içerir; yalnız ilk
// sayfaya bakılırsa yaklaşan randevular sonraki sayfalarda kalabilir. Sayfalar arasında kayan
// kayıtlar (araya yeni randevu girmesi) id ile tekilleştirilir.
export async function collectPages(fetchPage, maxPages) {
  const items = []
  const seen = new Set()
  for (let page = 0; page < maxPages; page += 1) {
    const data = await fetchPage(page)
    for (const item of data.items) {
      if (!seen.has(item.id)) {
        seen.add(item.id)
        items.push(item)
      }
    }
    if (!data.has_more || data.items.length === 0) break
  }
  return items
}

export function summarize(items, now = Date.now()) {
  const upcoming = items.filter((item) => Date.parse(item.slot.starts_at) > now)
  const pendingAs = (role) =>
    upcoming.filter((item) => item.status === 'pending' && item.my_role === role).length
  return {
    next: upcoming.find((item) => item.status === 'approved') ?? null,
    toAnswer: pendingAs('mentor'),
    waiting: pendingAs('mentee'),
  }
}
