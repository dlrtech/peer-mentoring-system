// "Ders al" ve "Ders ver" kesişen iki daire; kesişim "Tek hesap" (sorumlu: Berat).
// Tanıtım sayfasında ve giriş/kayıt ekranlarında kullanılır. Kesişim rengi CSS'te
// mix-blend-mode ile oluşur (indigo × safran = koyu mürdüm).

export default function PeerVenn({ className = '' }) {
  return (
    <figure
      className={`venn ${className}`.trim()}
      role="img"
      aria-label="Ders al ve Ders ver tek hesapta birleşir"
    >
      <span className="venn-circle venn-learn" aria-hidden="true">
        <span>Ders al</span>
      </span>
      <span className="venn-circle venn-teach" aria-hidden="true">
        <span>Ders ver</span>
      </span>
      <span className="venn-overlap" aria-hidden="true">
        Tek hesap
      </span>
    </figure>
  )
}
