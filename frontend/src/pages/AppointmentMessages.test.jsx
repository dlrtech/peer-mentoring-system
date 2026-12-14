// AppointmentMessages testleri (sorumlu: Berat): "Yeni mesaj" bildiriminden gelen kullanıcı
// randevudaki rolüne göre doğru listeye, mesajları açık olacak şekilde yönlendirilir.

import { render, screen } from '@testing-library/react'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../services/api.js'
import * as appointmentApi from '../services/appointmentApi.js'
import AppointmentMessages from './AppointmentMessages.jsx'

vi.mock('../services/appointmentApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  getAppointment: vi.fn(),
}))

function Landing({ name }) {
  const location = useLocation()
  return (
    <p>
      {name}: {String(location.state?.openMessagesFor)}
      {location.state?.requestFilter && ` / ${location.state.requestFilter}`}
    </p>
  )
}

function renderAt(path) {
  return render(
    <MemoryRouter initialEntries={[path]}>
      <Routes>
        <Route path="/randevular/:appointmentId/mesajlar" element={<AppointmentMessages />} />
        <Route path="/randevularim" element={<Landing name="Randevularım" />} />
        <Route path="/mentor/randevular" element={<Landing name="Mentör takvimi" />} />
        <Route path="/notifications" element={<p>Bildirimler</p>} />
      </Routes>
    </MemoryRouter>,
  )
}

beforeEach(() => {
  appointmentApi.getAppointment.mockReset()
})

describe('AppointmentMessages', () => {
  it('öğrenciyi Randevularım ekranına, mesajları açık olacak şekilde yönlendirir', async () => {
    appointmentApi.getAppointment.mockResolvedValue({ id: 15, my_role: 'mentee' })
    renderAt('/randevular/15/mesajlar')
    expect(screen.getByRole('status')).toHaveTextContent('Randevu açılıyor…')
    expect(await screen.findByText('Randevularım: 15')).toBeInTheDocument()
    expect(appointmentApi.getAppointment).toHaveBeenCalledWith('15', expect.any(Object))
  })

  it('mentörü Mentör takviminde randevunun sekmesine yönlendirir', async () => {
    appointmentApi.getAppointment.mockResolvedValue({
      id: 15,
      my_role: 'mentor',
      status: 'approved',
    })
    renderAt('/randevular/15/mesajlar')
    expect(await screen.findByText('Mentör takvimi: 15 / approved')).toBeInTheDocument()
  })

  it('kapanmış randevuda mentörü "Geçmiş" sekmesine yönlendirir', async () => {
    appointmentApi.getAppointment.mockResolvedValue({
      id: 15,
      my_role: 'mentor',
      status: 'completed',
    })
    renderAt('/randevular/15/mesajlar')
    expect(await screen.findByText('Mentör takvimi: 15 / past')).toBeInTheDocument()
  })

  it('randevu yoksa ya da taraf değilse açıklama ve bildirimlere dönüş bağlantısı gösterir', async () => {
    appointmentApi.getAppointment.mockRejectedValue(new ApiError(404, 'Randevu bulunamadı.'))
    renderAt('/randevular/99/mesajlar')
    expect(await screen.findByRole('alert')).toHaveTextContent(/Randevu bulunamadı/)
    expect(screen.getByRole('link', { name: 'Bildirimlere dön' })).toHaveAttribute(
      'href',
      '/notifications',
    )
  })
})
