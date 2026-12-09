// Mentör takvimi için tarih yardımcıları (sorumlu: Miraç).
// API tarihleri UTC döner (api-contract.md §18, §20); ekranda her zaman Türkiye saati gösterilir.
// Türkiye 2016'dan beri yaz saati uygulamadığı için girilen saat sabit +03:00 ile gönderilir.
// Biçimler Berat'ın randevu ekranlarıyla (#39, utils/dateTime.js) aynıdır: "10 Ocak Pazar", "09:00 – 10:00".

export const TIME_ZONE = 'Europe/Istanbul'
const OFFSET = '+03:00'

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

// Türkiye saatine göre gün, ör. "2027-01-10" (<input type="date"> değeri ile aynı biçim).
export const dayKey = (value) => dayKeyFormat.format(new Date(value))

// "10 Ocak Pazar"
export const formatDay = (iso) => dayLabelFormat.format(new Date(iso))

// "09:00"
export const formatTime = (iso) => timeFormat.format(new Date(iso))

// "10 Ocak Pazar · 09:00 – 10:00"
export const formatRange = (startsAt, endsAt) =>
  `${formatDay(startsAt)} · ${formatTime(startsAt)} – ${formatTime(endsAt)}`

// Formdaki gün ("2027-01-10") ve saat ("09:00") → "2027-01-10T09:00:00+03:00"
export const toTurkeyIso = (date, time) => `${date}T${time}:00${OFFSET}`

// Bugünün tarihi (Türkiye saatine göre); gün seçicinin en erken değeri.
export const todayKey = (now = Date.now()) => dayKey(now)

// Yarının tarihi (Türkiye saatine göre); formun varsayılan günü.
export const tomorrowKey = (now = Date.now()) => dayKey(now + 24 * 60 * 60 * 1000)
