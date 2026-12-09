// Randevu talebinin özeti (UC-4, sorumlu: Berat). 2. adımda ("Kontrol et") ve gönderimden sonra
// aynı biçimde gösterilir. Kullanıcı notu düz metin olarak basılır (React kaçışlar, XSS yok).

import { courseLabel } from '../../services/mentorApi.js'
import { formatDay, formatTimeRange } from '../../utils/dateTime.js'

export default function RequestSummary({ mentorName, course, slot, note, status }) {
  return (
    <dl className="request-summary">
      <dt>Mentör</dt>
      <dd>{mentorName}</dd>
      <dt>Ders</dt>
      <dd>{courseLabel(course)}</dd>
      <dt>Gün</dt>
      <dd>{formatDay(slot.starts_at)}</dd>
      <dt>Saat</dt>
      <dd>{formatTimeRange(slot.starts_at, slot.ends_at)}</dd>
      <dt>Not</dt>
      <dd>{note?.trim() ? note.trim() : <span className="text-muted">Not eklenmedi</span>}</dd>
      {status && (
        <>
          <dt>Durum</dt>
          <dd>{status}</dd>
        </>
      )}
    </dl>
  )
}
