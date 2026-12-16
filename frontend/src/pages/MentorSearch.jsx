// Ders adına göre mentör arama ekranı (sorumlu: Miraç). Rota: /mentor/search
// Durumlar: başlangıç, yükleniyor, sonuç listesi, boş sonuç ([]), hata.
// Kendi profilini dışarıda bırakma işi backend'dedir (Yusuf, search.py).
//
// Yapı (Faz 4 sadeleştirmesi, McCabe ≤ 10):
//   validateQuery  → girdi kuralı (1–100 karakter)
//   classifyError  → hatanın ekrandaki karşılığı (iptal / girdi hatası / hata kutusu)
//   useMentorSearch → istek, iptal ve sonuç durumu
//   SearchForm, SearchResults → ekranın iki parçası
//   useCourseShortcuts → sık zorlanılan derslerden tek tıkla arama kısayolları (Berat; liste
//                        gelmezse ya da bu derslerden hiçbiri katalogda yoksa gizli)
//   RatingFilter     → "En az puan" (Faz 5, Berat). Seçim değişince aynı ders min_rating ile
//                      yeniden aranır; süzme backend'de yapılır (arama sayfalı olabileceği için).

import { useCallback, useEffect, useRef, useState } from 'react'
import MentorCard from '../components/MentorCard.jsx'
import { getCourses, searchMentors } from '../services/mentorApi.js'
import { MIN_RATING_OPTIONS, minRatingLabel } from '../services/reviewRules.js'

const MAX_LENGTH = 100
const FALLBACK_ERROR = 'Arama yapılamadı.'
const SHORTCUT_COUNT = 8
const SKELETON_COUNT = 3

// Öğrencilerin en çok destek aradığı ilk yıl dersleri, gösterim sırasıyla. Kataloğun ilk dersleri
// (ör. Atatürk İlkeleri, Mühendislik Tarihi) kısayol için anlamlı değil; hangi derste mentör
// olduğunu söyleyen bir uç da yok. Bu yüzden liste elle seçildi.
const FEATURED_COURSES = [
  'Matematik I',
  'Matematik II',
  'Fizik I',
  'Bilgisayar Programlama I',
  'Nesne Yönelimli Programlama',
  'Veri Yapıları ve Algoritmalar',
  'Lineer Cebir',
  'Ayrık Matematik',
  'Olasılık ve İstatistik',
  'Fizik II',
  'Bilgisayar Programlama II',
  'Sayısal Analiz',
]

const normalize = (name) => name.trim().toLocaleLowerCase('tr')

// Seçilmiş derslerden katalogda gerçekten olanlar; ad katalogdaki yazılışıyla gösterilir.
// Ders adları benzersiz değil (aynı adlı iki ders olabilir); arama ada göre yapıldığı için
// her ad bir kez gösterilir.
function shortcutNames(courses, limit = SHORTCUT_COUNT) {
  const byName = new Map()
  for (const course of courses ?? []) {
    if (course?.name && !byName.has(normalize(course.name))) {
      byName.set(normalize(course.name), course.name)
    }
  }
  return FEATURED_COURSES.map((name) => byName.get(normalize(name)))
    .filter(Boolean)
    .slice(0, limit)
}

// Ders listesi bir kez istenir; hata olursa (ör. doğrulanmamış hesap) kısayollar hiç çizilmez.
function useCourseShortcuts() {
  const [names, setNames] = useState([])
  useEffect(() => {
    let active = true
    getCourses()
      .then((courses) => active && setNames(shortcutNames(courses)))
      .catch(() => {})
    return () => {
      active = false
    }
  }, [])
  return names
}

// Kırpılmış arama metni geçersizse kullanıcıya gösterilecek mesajı, geçerliyse null döndürür.
function validateQuery(query) {
  if (!query) return 'Aramak için bir ders adı yaz.'
  if (query.length > MAX_LENGTH) return `Ders adı en fazla ${MAX_LENGTH} karakter olabilir.`
  return null
}

// Arama hatasının ekrandaki karşılığı:
//   'aborted' → yeni arama ya da sayfadan çıkış yüzünden iptal; hiçbir şey gösterilmez
//   'invalid' → 422; FastAPI'nin İngilizce mesajı yerine kutunun altında Türkçe mesaj
//   'failed'  → hata kutusunda api.js'in Türkçe mesajı
function classifyError(error) {
  if (error?.name === 'AbortError') return { kind: 'aborted' }
  if (error?.status === 422) return { kind: 'invalid' }
  return { kind: 'failed', message: error?.message ?? FALLBACK_ERROR }
}

// Her yeni istek için önceki isteği iptal edip yeni bir sinyal verir; sayfadan çıkınca da iptal eder.
function useAbortSignal() {
  const controllerRef = useRef(null)
  useEffect(() => () => controllerRef.current?.abort(), [])
  return useCallback(() => {
    controllerRef.current?.abort()
    controllerRef.current = new AbortController()
    return controllerRef.current.signal
  }, [])
}

// Arama isteğinin durumu. 422 gelirse onInvalid çağrılır (girdi hatasını form gösterir).
function useMentorSearch(onInvalid) {
  const [state, setState] = useState({
    status: 'idle', // idle | loading | done | error
    results: [],
    searchedFor: '',
    minRating: null, // sonuçların hangi filtreyle geldiği
    errorMessage: '',
  })
  const nextSignal = useAbortSignal()

  // minRating null ise filtre gönderilmez (eski çağrı biçimi korunur).
  async function run(query, minRating = null) {
    const signal = nextSignal()
    setState((prev) => ({ ...prev, status: 'loading', errorMessage: '' }))
    try {
      const options = minRating === null ? { signal } : { signal, minRating }
      const data = await searchMentors(query, options)
      const results = Array.isArray(data) ? data : []
      setState({ status: 'done', results, searchedFor: query, minRating, errorMessage: '' })
    } catch (error) {
      const outcome = classifyError(error)
      if (outcome.kind === 'aborted') return
      if (outcome.kind === 'invalid') {
        setState((prev) => ({ ...prev, status: 'idle' }))
        onInvalid()
        return
      }
      setState((prev) => ({ ...prev, status: 'error', errorMessage: outcome.message }))
    }
  }

  return { ...state, run }
}

function CourseShortcuts({ names, onPick, disabled }) {
  if (names.length === 0) return null
  return (
    <div className="course-shortcuts">
      <p id="shortcuts-label" className="course-shortcuts-label">
        Derslerden seç:
      </p>
      <ul aria-labelledby="shortcuts-label">
        {names.map((name) => (
          <li key={name}>
            <button type="button" className="chip" onClick={() => onPick(name)} disabled={disabled}>
              {name}
            </button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function SearchForm({ value, onChange, onSubmit, error, inputRef, loading, shortcuts, onPick }) {
  return (
    <form onSubmit={onSubmit} noValidate className="card search-panel">
      <div className="field search-field">
        <label htmlFor="course-name">Ders adı</label>
        <div className="search-row">
          <input
            id="course-name"
            ref={inputRef}
            type="search"
            value={value}
            onChange={(event) => onChange(event.target.value)}
            placeholder="Örn. Matematik"
            maxLength={MAX_LENGTH}
            aria-invalid={error ? 'true' : 'false'}
            aria-describedby={error ? 'course-name-error' : undefined}
          />
          <button type="submit" className="btn btn-primary" disabled={loading}>
            {loading ? 'Aranıyor…' : 'Ara'}
          </button>
        </div>
        {error && (
          <span id="course-name-error" className="field-error">
            {error}
          </span>
        )}
      </div>
      <CourseShortcuts names={shortcuts} onPick={onPick} disabled={loading} />
    </form>
  )
}

function NoResults({ searchedFor }) {
  return (
    <div className="card search-empty">
      <h2>Sonuç bulunamadı</h2>
      <p className="text-muted">
        “{searchedFor}” dersini veren başka bir mentör yok. Farklı bir ders adı veya daha kısa bir
        kelime dene.
      </p>
    </div>
  )
}

// Yükleme sırasında da tıklanabilir kalır: kapatılırsa klavye odağı kaybolur; önceki istek
// zaten iptal edilir (useAbortSignal).
function RatingFilter({ value, onChange, groupRef }) {
  return (
    <div
      className="rating-filter"
      role="group"
      ref={groupRef}
      aria-labelledby="rating-filter-label"
    >
      <span id="rating-filter-label" className="rating-filter-label">
        En az puan
      </span>
      {MIN_RATING_OPTIONS.map((option) => (
        <button
          key={option ?? 'all'}
          type="button"
          className="day-chip"
          aria-pressed={option === value}
          onClick={() => onChange(option)}
        >
          {minRatingLabel(option)}
        </button>
      ))}
    </div>
  )
}

function countText(searchedFor, count, minRating) {
  if (minRating === null) return `“${searchedFor}” için ${count} mentör bulundu.`
  return `“${searchedFor}” için ${minRatingLabel(minRating)} puanlı ${count} mentör bulundu.`
}

// Filtreyle hiç sonuç gelmediyse ders aramasının boş sonucundan ayrı bir mesaj gösterilir.
function FilteredEmpty({ onClear }) {
  return (
    <div className="card search-empty">
      <p>Bu puan filtresine uyan mentör yok.</p>
      <button type="button" className="btn btn-secondary" onClick={onClear}>
        Tüm mentörleri göster
      </button>
    </div>
  )
}

function ResultList({ results, searchedFor, minRating, onClearFilter }) {
  return (
    <>
      <p className="search-count">{countText(searchedFor, results.length, minRating)}</p>
      {minRating !== null && (
        <p className="text-muted rating-filter-note">
          Yeterli değerlendirmesi (en az 3) olmayan mentörler puan filtresinde gösterilmez.
        </p>
      )}
      {results.length === 0 ? (
        <FilteredEmpty onClear={onClearFilter} />
      ) : (
        <div className="mentor-grid">
          {results.map((mentor) => (
            <MentorCard key={mentor.mentor_id} mentor={mentor} highlight={searchedFor} />
          ))}
        </div>
      )}
    </>
  )
}

// Yüklenirken kart iskeletleri; ekran okuyucuya değil, göze yöneliktir (düğme "Aranıyor…" der).
function ResultSkeleton() {
  return (
    <div className="mentor-grid" aria-hidden="true">
      {Array.from({ length: SKELETON_COUNT }, (_, index) => (
        <div key={index} className="card skeleton-card">
          <span className="skeleton skeleton-avatar" />
          <span className="skeleton skeleton-line" />
          <span className="skeleton skeleton-line skeleton-short" />
          <span className="skeleton skeleton-button" />
        </div>
      ))}
    </div>
  )
}

// Başlangıçta boş; yüklenirken iskelet; hata, boş sonuç veya sonuç listesini gösterir.
function SearchResults({ status, results, searchedFor, errorMessage, minRating, onClearFilter }) {
  if (status === 'error') {
    return (
      <div className="alert alert-error" role="alert">
        {errorMessage}
      </div>
    )
  }
  if (status === 'loading') return <ResultSkeleton />
  if (status !== 'done') return null
  if (results.length === 0 && minRating === null) return <NoResults searchedFor={searchedFor} />
  return (
    <ResultList
      results={results}
      searchedFor={searchedFor}
      minRating={minRating}
      onClearFilter={onClearFilter}
    />
  )
}

export default function MentorSearch() {
  const [courseName, setCourseName] = useState('')
  const [inputError, setInputError] = useState('')
  const [minRating, setMinRating] = useState(null)
  const inputRef = useRef(null)
  const filterRef = useRef(null)
  // Son istenen ders: arama sürerken filtre değişirse önceki dersle değil, bununla aranır.
  const lastQueryRef = useRef('')

  const showInputError = (message) => {
    setInputError(message)
    inputRef.current?.focus()
  }

  const search = useMentorSearch(() => showInputError(`Ders adı 1–${MAX_LENGTH} karakter olmalı.`))
  const shortcuts = useCourseShortcuts()

  function runSearch(query, rating) {
    lastQueryRef.current = query
    search.run(query, rating)
  }

  // Kullanıcı düzeltmeye başlayınca eski girdi hatası kalkar; yeni hata ancak aramada çıkar.
  function handleChange(value) {
    setCourseName(value)
    setInputError('')
  }

  function handlePick(name) {
    setCourseName(name)
    setInputError('')
    runSearch(name, minRating)
  }

  function handleSubmit(event) {
    event.preventDefault()
    const query = courseName.trim()
    const problem = validateQuery(query)
    if (problem) {
      showInputError(problem)
      return
    }
    setInputError('')
    runSearch(query, minRating)
  }

  // Filtre değişince son aranan ders yeni eşikle yeniden aranır.
  function changeMinRating(value) {
    setMinRating(value)
    if (lastQueryRef.current) runSearch(lastQueryRef.current, value)
  }

  // "Tüm mentörleri göster" düğmesi kalkacağı için odak filtredeki ilk düğmeye ("Tümü") taşınır.
  function clearFilter() {
    changeMinRating(null)
    filterRef.current?.querySelector('button')?.focus()
  }

  return (
    <main className="container">
      <h1>Mentör ara</h1>
      <p className="text-muted">
        Destek almak istediğin dersi yaz; o dersi veren öğrencileri listeleyelim.
      </p>

      <SearchForm
        value={courseName}
        onChange={handleChange}
        onSubmit={handleSubmit}
        error={inputError}
        inputRef={inputRef}
        loading={search.status === 'loading'}
        shortcuts={shortcuts}
        onPick={handlePick}
      />

      {search.searchedFor && (
        <RatingFilter value={minRating} onChange={changeMinRating} groupRef={filterRef} />
      )}

      <section aria-live="polite">
        <SearchResults {...search} onClearFilter={clearFilter} />
      </section>
    </main>
  )
}
