// Giriş yapmamış kullanıcının ana sayfası (sorumlu: Berat).
// Ana fikir görselde: "Ders al" ve "Ders ver" iki daire, kesişimleri "Tek hesap".
// Altında iki yol adım adım anlatılır; adımlar gerçekten sıralı olduğu için numaralıdır.

import { Link } from 'react-router-dom'

const PATHS = [
  {
    id: 'learn',
    title: 'Ders almak için',
    steps: [
      'Zorlandığın dersin adını ara; o dersi vermeye hazır akranlarını gör.',
      'Mentörün açtığı uygun saatlerden birini seç, istersen kısa bir not ekle.',
      'Mentör talebini onaylayınca randevun Randevularım sayfasında görünür.',
    ],
  },
  {
    id: 'teach',
    title: 'Ders vermek için',
    steps: [
      'Mentor profilini oluştur; verebileceğin dersleri ve aldığın harf notunu ekle.',
      'Mentör takviminde uygun olduğun gün ve saatleri aç.',
      'Gelen talepleri onayla ya da reddet; görüşme bitince tamamlandı olarak işaretle.',
    ],
  },
]

// Kesişim rengi CSS'te mix-blend-mode ile oluşur (indigo × safran = koyu mürdüm).
function PeerVenn() {
  return (
    <figure className="venn" role="img" aria-label="Ders al ve Ders ver tek hesapta birleşir">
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

export default function Landing() {
  return (
    <main className="landing">
      <section className="landing-hero" aria-labelledby="landing-title">
        <div className="landing-copy">
          <h1 id="landing-title" className="landing-title">
            Bu dersi geçen biri sana anlatsın.
          </h1>
          <p className="landing-lead">
            Akran Mentörlük, aynı üniversitedeki öğrencileri ders ders buluşturur. Zorlandığın
            derste üst sınıflardan destek al, iyi olduğun derste sen ders ver. İkisi için de tek
            hesap yeter.
          </p>
          <div className="actions">
            <Link to="/register" className="btn btn-primary btn-large">
              Kayıt ol
            </Link>
            <Link to="/login" className="btn btn-secondary btn-large">
              Giriş yap
            </Link>
          </div>
        </div>
        <PeerVenn />
      </section>

      <section className="landing-paths" aria-labelledby="how-title">
        <h2 id="how-title">Nasıl çalışır</h2>
        <div className="path-grid">
          {PATHS.map((path) => (
            <article key={path.id} className={`path path-${path.id}`}>
              <h3>{path.title}</h3>
              <ol className="path-steps">
                {path.steps.map((step) => (
                  <li key={step}>{step}</li>
                ))}
              </ol>
            </article>
          ))}
        </div>
      </section>
    </main>
  )
}
