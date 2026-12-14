// Randevu saatlerini ekranda göstermek için tarih yardımcıları (sorumlu: Berat).
// API tarihleri UTC döner (api-contract.md §18); kullanıcı her zaman Türkiye saatini görür.
// Tarayıcının saat dilimine güvenilmez: yurt dışındaki bir kullanıcı da aynı saati görmelidir.

export const TIME_ZONE = 'Europe/Istanbul'

const dayKeyFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
})

const dayLabelFormat = new Intl.DateTimeFormat('tr-TR', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'long',
  weekday: 'long',
})

const timeFormat = new Intl.DateTimeFormat('tr-TR', {
  timeZone: TIME_ZONE,
  hour: '2-digit',
  minute: '2-digit',
  hourCycle: 'h23',
})

// Türkiye saatine göre gün anahtarı, örn. "2027-01-10". Gruplama ve karşılaştırma için.
export const dayKey = (iso) => dayKeyFormat.format(new Date(iso))

// "10 Ocak Pazar"
export const formatDay = (iso) => dayLabelFormat.format(new Date(iso))

// "09:00"
export const formatTime = (iso) => timeFormat.format(new Date(iso))

// "09:00 – 10:00"
export const formatTimeRange = (startsAt, endsAt) =>
  `${formatTime(startsAt)} – ${formatTime(endsAt)}`

// Slotları Türkiye saatine göre günlere ayırır; gelen sıra korunur (API starts_at ASC döner).
// Dönüş: [{ key: "2027-01-10", label: "10 Ocak Pazar", slots: [...] }]
export function groupSlotsByDay(slots) {
  const groups = new Map()
  for (const slot of slots) {
    const key = dayKey(slot.starts_at)
    if (!groups.has(key)) groups.set(key, { key, label: formatDay(slot.starts_at), slots: [] })
    groups.get(key).slots.push(slot)
  }
  return [...groups.values()]
}

const datePartsFormat = new Intl.DateTimeFormat('tr-TR', {
  timeZone: TIME_ZONE,
  day: 'numeric',
  month: 'short',
  weekday: 'short',
})

// Takvim yaprağı görünümü için parçalar: { day: "14", month: "Ara", weekday: "Pzt" }
export function formatDateParts(iso) {
  const parts = Object.fromEntries(
    datePartsFormat.formatToParts(new Date(iso)).map((part) => [part.type, part.value]),
  )
  return { day: parts.day, month: parts.month, weekday: parts.weekday }
}
