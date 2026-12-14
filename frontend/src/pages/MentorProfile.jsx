// Mentor profili ekranı (sorumlu: Miraç). Rota: /mentor/profile
// - Profil yoksa (GET 404) profil oluşturma formu gösterilir.
// - Profil varsa bilgiler (düzenlenebilir), verilen dersler, ders çıkarma ve ders ekleme gösterilir.
// Aynı hesap ders vermeye devam ederken /mentor/search ile başka mentor da arayabilir.
//
// Parçalar: ProfileForm (oluşturma + düzenleme formu), MentorCourses (ders listesi ve ekleme),
// mentorProfileRules.js (doğrulama, değişen alanlar, hata mesajları).

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import MentorCourses from '../components/MentorCourses.jsx'
import ProfileForm from '../components/ProfileForm.jsx'
import { createProfile, getMyProfile, updateProfile } from '../services/mentorApi.js'
import {
  PROFILE_EXISTS_LOAD_FAILED,
  changedFields,
  normalizeProfile,
} from '../services/mentorProfileRules.js'

// Profil isteğinin durumu: loading | missing | ready | error
function useMyProfile() {
  const [state, setState] = useState({ status: 'loading', profile: null, errorMessage: '' })

  useEffect(() => {
    let active = true
    getMyProfile()
      .then((data) => active && setState({ status: 'ready', profile: normalizeProfile(data) }))
      .catch((error) => {
        if (!active) return
        if (error.status === 404) setState({ status: 'missing', profile: null })
        else setState({ status: 'error', profile: null, errorMessage: error.message })
      })
    return () => {
      active = false
    }
  }, [])

  const setProfile = (update) =>
    setState((prev) => ({ status: 'ready', profile: update(prev.profile) }))

  return { ...state, setProfile }
}

function CreateProfile({ onCreated }) {
  async function create(values) {
    try {
      onCreated(await createProfile(values))
    } catch (error) {
      if (error.status !== 409) throw error
      // Profil zaten var (ör. başka sekmede oluşturuldu): sayfayı yenilemeden mevcut profili yükle.
      try {
        onCreated(await getMyProfile())
      } catch {
        throw new Error(PROFILE_EXISTS_LOAD_FAILED)
      }
    }
  }

  return (
    <div className="profile-start">
      <section className="card">
        <h2>Mentor profili oluştur</h2>
        <p className="text-muted">
          Henüz mentor profilin yok. Profil oluşturunca ders ekleyebilir ve diğer öğrencilerin
          aramalarında görünebilirsin. Ders almaya devam etmek için ayrı hesap gerekmez.
        </p>
        <ProfileForm submitLabel="Profili oluştur" onSubmit={create} />
      </section>
      {/* Görünüm: Berat. Ders vermeye başlamanın üç adımı; ilki bu form. */}
      <aside className="profile-steps" aria-labelledby="profile-steps-heading">
        <h2 id="profile-steps-heading">Ders vermeye başlamak için</h2>
        <ol className="path-steps">
          <li>Bölümünü ve kendini kısaca yaz.</li>
          <li>Verebileceğin dersleri ekle; harf notun varsa onu da.</li>
          <li>Mentör takviminde uygun saatlerini aç.</li>
        </ol>
      </aside>
    </div>
  )
}

function ProfileSummary({ profile, onEdit }) {
  return (
    <section className="card profile-summary" aria-labelledby="profile-info">
      <h2 id="profile-info" className="visually-hidden">
        Profil bilgilerin
      </h2>
      <dl className="profile-facts">
        <dt>Bölüm</dt>
        <dd className="profile-department">{profile.department}</dd>
        <dt>Tanıtım</dt>
        <dd>{profile.bio}</dd>
      </dl>
      <div className="actions">
        <button type="button" className="btn btn-secondary" onClick={onEdit}>
          Profili düzenle
        </button>
        <Link to="/mentor/randevular" className="btn btn-ghost">
          Uygun saatlerini yönet
        </Link>
      </div>
    </section>
  )
}

function EditProfile({ profile, onSaved, onCancel }) {
  async function save(values) {
    const changes = changedFields(profile, values)
    if (!changes) {
      onCancel()
      return
    }
    onSaved(await updateProfile(changes))
  }

  return (
    <section className="card">
      <h2>Profili düzenle</h2>
      <ProfileForm
        initialValues={{ bio: profile.bio, department: profile.department }}
        submitLabel="Kaydet"
        onSubmit={save}
        onCancel={onCancel}
      />
    </section>
  )
}

function ReadyProfile({ profile, setProfile }) {
  const [editing, setEditing] = useState(false)
  const [notice, setNotice] = useState('')

  function handleSaved(updated) {
    setProfile(() => normalizeProfile(updated))
    setEditing(false)
    setNotice('Profilin güncellendi.')
  }

  function startEditing() {
    setNotice('')
    setEditing(true)
  }

  const addCourse = (course) =>
    setProfile((prev) => ({ ...prev, courses: [...prev.courses, course] }))
  const removeCourse = (courseId) =>
    setProfile((prev) => ({
      ...prev,
      courses: prev.courses.filter((item) => item.id !== courseId),
    }))

  return (
    <>
      {notice && (
        <div className="alert alert-success" role="status">
          {notice}
        </div>
      )}
      {editing ? (
        <EditProfile profile={profile} onSaved={handleSaved} onCancel={() => setEditing(false)} />
      ) : (
        <ProfileSummary profile={profile} onEdit={startEditing} />
      )}
      <MentorCourses courses={profile.courses} onAdded={addCourse} onRemoved={removeCourse} />
    </>
  )
}

export default function MentorProfile() {
  const { status, profile, errorMessage, setProfile } = useMyProfile()

  return (
    <main className="container">
      <h1>Mentor profilim</h1>

      {status === 'loading' && <p className="text-muted">Profil yükleniyor…</p>}

      {status === 'error' && (
        <div className="alert alert-error" role="alert">
          {errorMessage}
        </div>
      )}

      {status === 'missing' && (
        <CreateProfile onCreated={(created) => setProfile(() => normalizeProfile(created))} />
      )}

      {status === 'ready' && <ReadyProfile profile={profile} setProfile={setProfile} />}

      <p className="page-footnote">
        Sen de destek almak mı istiyorsun? <Link to="/mentor/search">Başka mentorları ara</Link>
      </p>
    </main>
  )
}
