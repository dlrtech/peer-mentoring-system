// Ders adına göre mentor arama ekranı (sorumlu: Miraç). Rota: /mentor/search
// Durumlar: başlangıç, yükleniyor, sonuç listesi, boş sonuç ([]), hata.
// Kendi profilini dışarıda bırakma işi backend'dedir (Yusuf, search.py).
//
// Yapı (Faz 4 sadeleştirmesi, McCabe ≤ 10):
//   validateQuery  → girdi kuralı (1–100 karakter)
//   classifyError  → hatanın ekrandaki karşılığı (iptal / girdi hatası / hata kutusu)
//   useMentorSearch → istek, iptal ve sonuç durumu
//   SearchForm, SearchResults → ekranın iki parçası

import { useCallback, useEffect, useRef, useState } from 'react'
import MentorCard from '../components/MentorCard.jsx'
import { searchMentors } from '../services/mentorApi.js'

const MAX_LENGTH = 100
const FALLBACK_ERROR = 'Arama yapılamadı.'

const formStyle = {
  display: 'flex',
  gap: 'var(--space-2)',
  alignItems: 'flex-start',
  flexWrap: 'wrap',
}

const listStyle = {
  display: 'grid',
  gap: 'var(--space-4)',
  gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))',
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
    errorMessage: '',
  })
  const nextSignal = useAbortSignal()

  async function run(query) {
    const signal = nextSignal()
    setState((prev) => ({ ...prev, status: 'loading', errorMessage: '' }))
    try {
      const data = await searchMentors(query, { signal })
      const results = Array.isArray(data) ? data : []
      setState({ status: 'done', results, searchedFor: query, errorMessage: '' })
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

function SearchForm({ value, onChange, onSubmit, error, inputRef, loading }) {
  return (
    <form
      onSubmit={onSubmit}
      noValidate
      className="card"
      style={{ marginBottom: 'var(--space-6)' }}
    >
      <div className="field" style={{ marginBottom: 0 }}>
        <label htmlFor="course-name">Ders adı</label>
        <div style={formStyle}>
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
            style={{ flex: '1 1 240px' }}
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
    </form>
  )
}

function NoResults({ searchedFor }) {
  return (
    <div className="card">
      <h2 style={{ fontSize: '1.125rem' }}>Sonuç bulunamadı</h2>
      <p className="text-muted" style={{ marginBottom: 0 }}>
        “{searchedFor}” dersini veren başka bir mentor yok. Farklı bir ders adı veya daha kısa bir
        kelime dene.
      </p>
    </div>
  )
}

function ResultList({ results, searchedFor }) {
  return (
    <>
      <p className="text-muted">
        “{searchedFor}” için {results.length} mentor bulundu.
      </p>
      <div style={listStyle}>
        {results.map((mentor) => (
          <MentorCard key={mentor.mentor_id} mentor={mentor} />
        ))}
      </div>
    </>
  )
}

// Başlangıçta ve yüklenirken boş; hata, boş sonuç veya sonuç listesini gösterir.
function SearchResults({ status, results, searchedFor, errorMessage }) {
  if (status === 'error') {
    return (
      <div className="alert alert-error" role="alert">
        {errorMessage}
      </div>
    )
  }
  if (status !== 'done') return null
  if (results.length === 0) return <NoResults searchedFor={searchedFor} />
  return <ResultList results={results} searchedFor={searchedFor} />
}

export default function MentorSearch() {
  const [courseName, setCourseName] = useState('')
  const [inputError, setInputError] = useState('')
  const inputRef = useRef(null)

  const showInputError = (message) => {
    setInputError(message)
    inputRef.current?.focus()
  }

  const search = useMentorSearch(() => showInputError(`Ders adı 1–${MAX_LENGTH} karakter olmalı.`))

  function handleSubmit(event) {
    event.preventDefault()
    const query = courseName.trim()
    const problem = validateQuery(query)
    if (problem) {
      showInputError(problem)
      return
    }
    setInputError('')
    search.run(query)
  }

  return (
    <main className="container">
      <h1>Mentor ara</h1>
      <p className="text-muted">
        Destek almak istediğin dersi yaz; o dersi veren öğrencileri listeleyelim.
      </p>

      <SearchForm
        value={courseName}
        onChange={setCourseName}
        onSubmit={handleSubmit}
        error={inputError}
        inputRef={inputRef}
        loading={search.status === 'loading'}
      />

      <section aria-live="polite">
        <SearchResults {...search} />
      </section>
    </main>
  )
}
