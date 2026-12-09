// Ana sayfa randevu özeti (sorumlu: Berat). Liste starts_at'e göre artan gelir (§18).
//   next     → başlamamış ilk onaylı randevu
//   toAnswer → mentör olarak yanıtlanmayı bekleyen talepler
//   waiting  → öğrenci olarak gönderilmiş, onay bekleyen talepler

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
