// Yıldız gösterimi (Faz 5, sorumlu: Berat). Yalnızca göze yöneliktir (aria-hidden): puanı
// ekran okuyucuya çağıran bileşen metin olarak verir ("5 üzerinden 4").

const STAR_PATH = 'M12 2.5l2.9 6.1 6.6.8-4.9 4.6 1.3 6.6L12 17.3l-5.9 3.3 1.3-6.6-4.9-4.6 6.6-.8z'

export function Star({ filled, size = 18 }) {
  return (
    <svg
      className="star"
      data-filled={filled || undefined}
      width={size}
      height={size}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path d={STAR_PATH} />
    </svg>
  )
}

// value: 1–5 tam sayı.
export default function Stars({ value, size }) {
  return (
    <span className="stars" aria-hidden="true">
      {[1, 2, 3, 4, 5].map((n) => (
        <Star key={n} filled={n <= value} size={size} />
      ))}
    </span>
  )
}
