// Puanlama ve yorum kuralları (Faz 5, sorumlu: Berat). Sözleşme: Hilal'in 13 Aralık mesajı;
// api-contract.md'ye eklenince oradaki bölüme bakılmalı.
// Kurallar backend'de de denetlenir; buradakiler yalnızca ekranın doğru düğmeyi göstermesi ve
// gereksiz 422 almaması içindir.

export const COMMENT_MAX_LENGTH = 1000

// Puanın anlamı: yıldızların yanında ve ekran okuyucuda okunur.
export const RATING_LABELS = {
  1: 'Hiç faydalı olmadı',
  2: 'Az faydalı',
  3: 'İdare eder',
  4: 'Faydalı',
  5: 'Çok faydalı',
}

// Arama sayfasındaki "En az puan" seçenekleri. null: filtre yok.
export const MIN_RATING_OPTIONS = [null, 3, 3.5, 4, 4.5]

const oneDecimal = new Intl.NumberFormat('tr-TR', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

// 4.5 → "4,5". Ortalama backend'den 0,5 adımlarıyla yuvarlanmış gelir (#66); burada yalnızca
// Türkçe ondalık virgülü ve sabit tek basamak (5 → "5,0") için biçimlendirilir.
export const formatRating = (value) => oneDecimal.format(value)

// Filtre seçeneğinin etiketi: null → "Tümü", 3.5 → "3,5+".
export const minRatingLabel = (value) =>
  value === null ? 'Tümü' : `${new Intl.NumberFormat('tr-TR').format(value)}+`

// Süzme backend'de yapılır (#66): filtre, ekranda görünen yuvarlanmış ortalamaya uygulanır ve
// 3'ten az değerlendirmesi olan (average_rating null) mentörler dahil edilmez. Bu fonksiyon
// yalnızca örnek veri (mock) içindir. Filtre seçili değilken puansız mentörler listelenir.
export function passesMinRating(mentor, minRating) {
  if (minRating === null) return true
  return typeof mentor.average_rating === 'number' && mentor.average_rating >= minRating
}

// Ortalama ancak en az bir değerlendirme varsa gösterilir.
export const hasRating = (mentor) =>
  typeof mentor?.average_rating === 'number' && (mentor.review_count ?? 0) > 0

// "Değerlendir" düğmesi gösterilsin mi? Diğer randevu düğmeleri gibi backend'in allowed_actions
// listesine bağlıdır (api-contract.md §23: "review"). Mentör hesabını kapatınca bitmiş onaylı
// randevu da puanlanabilir; bunu yalnızca backend bilir.
export function canReview(appointment) {
  if (appointment?.my_role && appointment.my_role !== 'mentee') return false
  const actions = appointment?.allowed_actions ?? []
  return actions.includes('review') && appointment.my_rating == null
}

// Boş veya yalnızca boşluk olan yorum gönderilmez: API boş metni 422 ile reddeder.
export function toReviewBody({ rating, comment }) {
  const text = comment?.trim()
  return { rating, comment: text ? text : null }
}

// Ortalama gösterilemiyorsa nedeni: değerlendirme hiç yok ya da 3'ten az (#66: gizlilik için
// average_rating null döner ama review_count dolu olabilir).
export function noRatingText(mentor) {
  return (mentor?.review_count ?? 0) > 0
    ? 'Henüz yeterli değerlendirme yok'
    : 'Henüz değerlendirme yok'
}
