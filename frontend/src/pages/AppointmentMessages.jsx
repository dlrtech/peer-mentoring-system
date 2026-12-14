// "Yeni mesaj" bildiriminden gelinen ara sayfa (Faz 5, sorumlu: Berat).
// Bildirim alıcının bu randevudaki rolünü söylemediği için randevu bir kez istenir
// (GET /appointments/{id}, §18) ve kullanıcı kendi listesine yönlendirilir; liste ekranı
// o randevunun mesaj bölümünü açık getirir (state.openMessagesFor).

import { useEffect, useState } from 'react'
import { Link, Navigate, useParams } from 'react-router-dom'
import { appointmentErrorMessage, getAppointment } from '../services/appointmentApi.js'

export default function AppointmentMessages() {
  const { appointmentId } = useParams()
  const [result, setResult] = useState(null) // { appointment } | { error }

  useEffect(() => {
    const controller = new AbortController()
    getAppointment(appointmentId, { signal: controller.signal })
      .then((appointment) => setResult({ appointment }))
      .catch((error) => {
        if (error?.name === 'AbortError') return
        setResult({
          error:
            error?.status === 404
              ? 'Randevu bulunamadı ya da bu randevunun tarafı değilsin.'
              : appointmentErrorMessage(error),
        })
      })
    return () => controller.abort()
  }, [appointmentId])

  if (result?.appointment) {
    const { appointment } = result
    const to = appointment.my_role === 'mentor' ? '/mentor/randevular' : '/randevularim'
    return <Navigate to={to} replace state={{ openMessagesFor: appointment.id }} />
  }

  return (
    <main className="container">
      <h1>Mesajlar</h1>
      {result?.error ? (
        <div className="alert alert-error" role="alert">
          <p>{result.error}</p>
          <p>
            <Link to="/notifications">Bildirimlere dön</Link>
          </p>
        </div>
      ) : (
        <p role="status">Randevu açılıyor…</p>
      )}
    </main>
  )
}
