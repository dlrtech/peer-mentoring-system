// Mentor profilindeki "Verdiğin dersler" bölümü (sorumlu: Miraç).
// - Ders listesi: "KOD · Ad", varsa harf notu ve onaylı "Çıkar" (DELETE /mentors/courses/{id})
// - Ders ekleme: ders + isteğe bağlı harf notu (POST /mentors/courses)
// Notu değiştirmek için ayrı bir uç yoktur (api-contract §12): ders çıkarılıp notuyla yeniden eklenir.

import { useEffect, useState } from 'react'
import {
  LETTER_GRADES,
  addCourse,
  courseLabel,
  getCourses,
  removeCourse,
} from '../services/mentorApi.js'
import { addCourseErrorMessage, removeCourseErrorMessage } from '../services/mentorProfileRules.js'

const listStyle = { listStyle: 'none', padding: 0, margin: '0 0 var(--space-4)' }

const itemStyle = {
  display: 'flex',
  alignItems: 'center',
  flexWrap: 'wrap',
  gap: 'var(--space-2)',
  padding: 'var(--space-2) 0',
  borderBottom: '1px solid var(--color-border)',
}

const fieldRowStyle = { display: 'flex', gap: 'var(--space-3)', flexWrap: 'wrap' }

function CourseItem({ course, removing, onRemove }) {
  const [confirming, setConfirming] = useState(false)
  const label = courseLabel(course)

  return (
    <li style={itemStyle}>
      <span className="course-label" style={{ flex: '1 1 200px' }}>
        {label}
      </span>
      {course.letter_grade && <span className="badge">Not: {course.letter_grade}</span>}
      {confirming ? (
        <span role="group" aria-label={`${label} dersini çıkarmayı onayla`} style={fieldRowStyle}>
          <button
            type="button"
            className="btn btn-primary btn-small"
            onClick={() => onRemove(course)}
            disabled={removing}
          >
            {removing ? 'Çıkarılıyor…' : 'Evet, çıkar'}
          </button>
          <button
            type="button"
            className="btn btn-secondary btn-small"
            onClick={() => setConfirming(false)}
            disabled={removing}
          >
            Vazgeç
          </button>
        </span>
      ) : (
        <button
          type="button"
          className="btn btn-secondary btn-small"
          aria-label={`${label} dersini çıkar`}
          onClick={() => setConfirming(true)}
        >
          Çıkar
        </button>
      )}
    </li>
  )
}

function useCourseCatalog() {
  const [courses, setCourses] = useState([])
  const [error, setError] = useState('')
  useEffect(() => {
    let active = true
    getCourses()
      .then((data) => active && setCourses(Array.isArray(data) ? data : []))
      .catch((failure) => active && setError(failure.message))
    return () => {
      active = false
    }
  }, [])
  return { courses, error }
}

function AddCourseForm({ myCourses, onAdded, onMessage }) {
  const { courses, error: catalogError } = useCourseCatalog()
  const [selectedId, setSelectedId] = useState('')
  const [grade, setGrade] = useState('')
  const [adding, setAdding] = useState(false)

  const myCourseIds = new Set(myCourses.map((course) => course.id))
  const availableCourses = courses.filter((course) => !myCourseIds.has(course.id))
  const noneLeft = availableCourses.length === 0

  async function handleAdd(event) {
    event.preventDefault()
    if (!selectedId) {
      onMessage({ type: 'error', text: 'Eklemek için bir ders seç.' })
      return
    }
    const course = courses.find((item) => item.id === Number(selectedId))
    setAdding(true)
    onMessage(null)
    try {
      await addCourse(course.id, grade || undefined)
      onAdded({ id: course.id, code: course.code, name: course.name, letter_grade: grade || null })
      setSelectedId('')
      setGrade('')
      onMessage({ type: 'success', text: `${courseLabel(course)} profiline eklendi.` })
    } catch (failure) {
      onMessage({ type: 'error', text: addCourseErrorMessage(failure) })
    } finally {
      setAdding(false)
    }
  }

  if (catalogError) {
    return (
      <div className="alert alert-error" role="alert">
        Ders listesi yüklenemedi: {catalogError}
      </div>
    )
  }

  return (
    <form onSubmit={handleAdd} noValidate>
      <div style={fieldRowStyle}>
        <div className="field" style={{ flex: '2 1 240px' }}>
          <label htmlFor="course-select">Ders ekle</label>
          <select
            id="course-select"
            value={selectedId}
            onChange={(event) => setSelectedId(event.target.value)}
            disabled={noneLeft}
          >
            <option value="">
              {noneLeft && courses.length > 0 ? 'Tüm dersler ekli' : 'Ders seç'}
            </option>
            {availableCourses.map((course) => (
              <option key={course.id} value={course.id}>
                {courseLabel(course)}
              </option>
            ))}
          </select>
        </div>
        <div className="field" style={{ flex: '1 1 160px' }}>
          <label htmlFor="grade-select">Harf notun (isteğe bağlı)</label>
          <select
            id="grade-select"
            value={grade}
            onChange={(event) => setGrade(event.target.value)}
            disabled={noneLeft}
            aria-describedby="grade-hint"
          >
            <option value="">Not girmeden ekle</option>
            {LETTER_GRADES.map((value) => (
              <option key={value} value={value}>
                {value}
              </option>
            ))}
          </select>
        </div>
      </div>
      <p id="grade-hint" className="text-muted" style={{ fontSize: '0.875rem' }}>
        Notu değiştirmek için dersi çıkarıp notuyla yeniden ekleyebilirsin.
      </p>
      <button type="submit" className="btn btn-primary" disabled={adding || noneLeft}>
        {adding ? 'Ekleniyor…' : 'Dersi ekle'}
      </button>
    </form>
  )
}

export default function MentorCourses({ courses, onAdded, onRemoved }) {
  const [message, setMessage] = useState(null) // { type: 'success' | 'error', text }
  const [removingId, setRemovingId] = useState(null)

  async function handleRemove(course) {
    setRemovingId(course.id)
    setMessage(null)
    try {
      await removeCourse(course.id)
      onRemoved(course.id)
      setMessage({ type: 'success', text: `${courseLabel(course)} profilinden çıkarıldı.` })
    } catch (error) {
      if (error.status === 404) {
        // Ders bu arada (ör. başka sekmede) çıkarılmış: listeyi sunucuyla eşitle.
        onRemoved(course.id)
        setMessage({ type: 'success', text: `${courseLabel(course)} zaten profilinde değildi.` })
      } else {
        setMessage({ type: 'error', text: removeCourseErrorMessage(error) })
      }
    } finally {
      setRemovingId(null)
    }
  }

  return (
    <section className="card" style={{ marginTop: 'var(--space-6)' }}>
      <h2>Verdiğin dersler</h2>

      {courses.length === 0 ? (
        <p className="text-muted">Henüz ders eklemedin. Aşağıdan ilk dersini ekle.</p>
      ) : (
        <ul style={listStyle}>
          {courses.map((course) => (
            <CourseItem
              key={course.id}
              course={course}
              removing={removingId === course.id}
              onRemove={handleRemove}
            />
          ))}
        </ul>
      )}

      {message && (
        <div
          className={`alert alert-${message.type}`}
          role={message.type === 'error' ? 'alert' : 'status'}
        >
          {message.text}
        </div>
      )}

      <AddCourseForm myCourses={courses} onAdded={onAdded} onMessage={setMessage} />
    </section>
  )
}
