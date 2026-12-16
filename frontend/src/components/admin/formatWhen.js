// Admin ekranlarında tarih + saat, Türkiye saatiyle: "14 Aralık Pazartesi 12:00".
import { formatDay, formatTime } from '../../utils/dateTime.js'

export const formatWhen = (iso) => `${formatDay(iso)} ${formatTime(iso)}`
