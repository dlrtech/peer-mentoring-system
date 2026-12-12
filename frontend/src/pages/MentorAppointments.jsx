// /mentor/randevular: mentörün takvimi ve gelen randevu talepleri (sorumlu: Miraç).
// Uygunluk saatleri (§20) mentör profili ister; profil yoksa uç 404 döner ve sayfa profil
// oluşturmaya yönlendirir. Gelen talepler (§18) profil varken gösterilir.

import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import IncomingRequests from '../components/mentor/IncomingRequests.jsx'
import SlotManager from '../components/mentor/SlotManager.jsx'
import { detailMessage, listSlots } from '../services/mentorAppointmentApi.js'

function useSlots() {
  const [state, setState] = useState({ status: 'loading', slots: [], error: null })
  const [attempt, setAttempt] = useState(0)

  useEffect(() => {
    let active = true
    listSlots()
      .then((slots) => active && setState({ status: 'ready', slots, error: null }))
      .catch((error) => active && setState({ status: 'error', slots: [], error }))
    return () => {
      active = false
    }
  }, [attempt])

  function retry() {
    setState({ status: 'loading', slots: [], error: null })
    setAttempt((value) => value + 1)
  }

  // SlotManager listeyi güncelleme fonksiyonuyla değiştirir: setSlots((current) => ...)
  const setSlots = (update) => setState((current) => ({ ...current, slots: update(current.slots) }))

  return { ...state, retry, setSlots }
}

function LoadError({ error, onRetry }) {
  if (error.status === 404) {
    return (
      <section className="card">
        <h2>Önce mentor profili oluştur</h2>
        <p>Uygun saat ekleyebilmek ve randevu talebi alabilmek için bir mentor profilin olmalı.</p>
        <Link to="/mentor/profile" className="btn btn-primary">
          Mentor profili oluştur
        </Link>
      </section>
    )
  }
  return (
    <div className="alert alert-error" role="alert">
      <p style={{ margin: 0 }}>Takvim yüklenemedi: {detailMessage(error)}</p>
      <button type="button" className="btn btn-secondary btn-small" onClick={onRetry}>
        Tekrar dene
      </button>
    </div>
  )
}

export default function MentorAppointments() {
  const { status, slots, error, retry, setSlots } = useSlots()

  return (
    <main className="container">
      <h1>Mentör takvimi</h1>
      <p className="text-muted page-lead">
        Gelen randevu taleplerini yanıtla ve öğrencilerin seçebileceği saatleri yönet.
      </p>

      {status === 'loading' && <p className="text-muted">Takvim yükleniyor…</p>}
      {status === 'error' && <LoadError error={error} onRetry={retry} />}
      {/* Geniş ekranda solda talepler, sağda saatler (görünüm: Berat). */}
      {status === 'ready' && (
        <div className="mentor-desk">
          <IncomingRequests />
          <SlotManager slots={slots} onChange={setSlots} />
        </div>
      )}
    </main>
  )
}
