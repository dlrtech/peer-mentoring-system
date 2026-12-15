// Mentörün ortalama puanı ve değerlendirme sayısı (Faz 5, sorumlu: Berat).
// Arama kartında tek satır olarak gösterilir. Ortalama backend'den 0,5 adımlarıyla yuvarlanmış gelir (#66).

import { formatRating, hasRating, noRatingText } from '../../services/reviewRules.js'
import { Star } from './Stars.jsx'

export default function MentorRating({ mentor }) {
  if (!hasRating(mentor)) {
    return <p className="mentor-rating mentor-rating-empty">{noRatingText(mentor)}</p>
  }
  return (
    <p className="mentor-rating">
      <Star filled size={16} />
      <span className="visually-hidden">Ortalama puan: 5 üzerinden</span>
      <strong className="mentor-rating-value">{formatRating(mentor.average_rating)}</strong>
      <span className="text-muted">({mentor.review_count} değerlendirme)</span>
    </p>
  )
}
