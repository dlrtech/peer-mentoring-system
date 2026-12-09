// Randevu durumu etiketi (UC-4, sorumlu: Berat; UC-5 paneliyle ortak kullanılabilir).
// T8: durum yalnızca renkle değil, renk + ikon + metinle gösterilir (renk körlüğü).
// İkon süs amaçlıdır (aria-hidden); ekran okuyucu yalnızca metni okur.

import { statusLabel } from '../../services/appointmentApi.js'

const ICONS = {
  pending: '⏳',
  approved: '✓',
  rejected: '✕',
  cancelled: '⊘',
  completed: '★',
}

export default function StatusBadge({ status }) {
  return (
    <span className={`status-badge status-${status}`}>
      <span aria-hidden="true">{ICONS[status] ?? '•'}</span> {statusLabel(status)}
    </span>
  )
}
