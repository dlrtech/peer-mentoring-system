// Ana sayfa randevu özeti (sorumlu: Berat). Liste starts_at'e göre artan gelir (§18).
//   next     → bitmemiş ilk onaylı randevu (şu an devam eden dahil; ongoing ile işaretlenir)
//   toAnswer → mentör olarak yanıtlanmayı bekleyen talepler
//   waiting  → öğrenci olarak gönderilmiş, onay bekleyen talepler
// Süzme backend'de yapılır (ends_after / starts_from, Yusuf #54 #55); buradaki tarih kontrolü
// yalnızca istekle yanıt arasında geçen süre için bir güvencedir.

// Sayfalı listeyi has_more bitene kadar toplar (en fazla maxPages sayfa). Sayfalar arasında kayan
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

// approved: ends_after=<şimdi> ile gelen onaylı randevular; pending: starts_from=<şimdi> ile
// gelen talepler.
export function summarize({ approved, pending }, now = Date.now()) {
  const next =
    approved.find((item) => item.status === 'approved' && Date.parse(item.slot.ends_at) > now) ??
    null
  const open = pending.filter(
    (item) => item.status === 'pending' && Date.parse(item.slot.starts_at) >= now,
  )
  const pendingAs = (role) => open.filter((item) => item.my_role === role).length
  return {
    next: next && { ...next, ongoing: Date.parse(next.slot.starts_at) <= now },
    toAnswer: pendingAs('mentor'),
    waiting: pendingAs('mentee'),
  }
}
