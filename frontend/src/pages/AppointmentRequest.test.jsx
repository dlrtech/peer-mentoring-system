// AppointmentRequest sayfası testleri (UC-4, sorumlu: Berat).
// Servis katmanı sahte (vi.mock); sayfanın akışı, doğrulama, hata ve erişilebilirlik davranışı denenir.

import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes, useLocation } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../services/api.js'
import * as appointmentApi from '../services/appointmentApi.js'
import AppointmentRequest from './AppointmentRequest.jsx'

vi.mock('../services/appointmentApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  getAvailableSlots: vi.fn(),
  listAppointments: vi.fn(),
  createAppointment: vi.fn(),
}))

const MENTOR = {
  mentor_id: 2,
  full_name: 'Zeynep Arslan',
  department: 'Yazılım Mühendisliği',
  bio: '',
  courses: [
    { id: 1, code: 'BYM105', name: 'Matematik I' },
    { id: 3, code: 'BYM302', name: 'Algoritma Analizi' },
  ],
}

// Türkiye saati: 10 Ocak Pazar 10:00, 14:00; 11 Ocak Pazartesi 09:00
const SLOTS = [
  { id: 1, starts_at: '2027-01-10T07:00:00Z', ends_at: '2027-01-10T08:00:00Z' },
  { id: 2, starts_at: '2027-01-10T11:00:00Z', ends_at: '2027-01-10T12:00:00Z' },
  { id: 3, starts_at: '2027-01-11T06:00:00Z', ends_at: '2027-01-11T07:00:00Z' },
]

const CREATED = {
  id: 15,
  status: 'pending',
  request_note: 'Türev',
  slot: SLOTS[0],
  course: MENTOR.courses[0],
  mentor: { id: 102, full_name: 'Zeynep Arslan' },
  mentee: { id: 1, full_name: 'Ayşe Yılmaz' },
  my_role: 'mentee',
  allowed_actions: ['cancel', 'message'],
}

// Yönlendirmeyi doğrulamak için Randevularım yerine basit bir sayfa: taşınan kimliği yazar.
function MyAppointmentsProbe() {
  const { state } = useLocation()
  return <p>Randevularım sayfası (yeni: {state?.createdId})</p>
}

function renderPage({ mentor = MENTOR, path = '/mentors/2/randevu-talebi' } = {}) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: path, state: mentor ? { mentor } : null }]}>
      <Routes>
        <Route path="/mentors/:mentorId/randevu-talebi" element={<AppointmentRequest />} />
        <Route path="/randevularim" element={<MyAppointmentsProbe />} />
      </Routes>
    </MemoryRouter>,
  )
}

const timeOption = (name) => screen.getByRole('radio', { name: new RegExp(name) })

async function fillStepOne(user, { course = 'BYM105 · Matematik I', time = '10:00' } = {}) {
  await screen.findByRole('radio', { name: /10:00/ })
  if (course) await user.selectOptions(screen.getByLabelText('Ders'), course)
  if (time) await user.click(timeOption(time))
}

beforeEach(() => {
  appointmentApi.getAvailableSlots.mockResolvedValue(SLOTS)
  appointmentApi.listAppointments.mockResolvedValue({ items: [], has_more: false })
  appointmentApi.createAppointment.mockResolvedValue(CREATED)
})

describe('giriş ve yükleme', () => {
  it('mentör bilgisi yoksa (sayfa yenilendi) aramaya yönlendirir', () => {
    renderPage({ mentor: null })
    expect(screen.getByText(/Mentör bilgisi bulunamadı/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Mentör ara' })).toHaveAttribute(
      'href',
      '/mentor/search',
    )
    expect(appointmentApi.getAvailableSlots).not.toHaveBeenCalled()
  })

  it('adresteki kimlik ile taşınan mentör uyuşmazsa formu göstermez', () => {
    renderPage({ path: '/mentors/99/randevu-talebi' })
    expect(screen.getByText(/Mentör bilgisi bulunamadı/)).toBeInTheDocument()
  })

  it('boş saatleri ve aktif randevuları ister, günleri ve saatleri Türkiye saatiyle gösterir', async () => {
    renderPage()
    expect(screen.getByRole('status')).toHaveTextContent('Boş saatler yükleniyor')

    expect(await screen.findByRole('button', { name: /10 Ocak Pazar/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.getByRole('button', { name: /11 Ocak Pazartesi/ })).toBeInTheDocument()
    expect(timeOption('10:00 – 11:00')).toBeInTheDocument()
    expect(timeOption('14:00 – 15:00')).toBeInTheDocument()

    expect(appointmentApi.getAvailableSlots).toHaveBeenCalledWith(2, expect.any(Object))
    expect(appointmentApi.listAppointments).toHaveBeenCalledWith(
      { statuses: ['pending', 'approved'], limit: 50 },
      expect.any(Object),
    )
  })

  it('başka güne geçince o günün saatleri görünür', async () => {
    const user = userEvent.setup()
    renderPage()
    await user.click(await screen.findByRole('button', { name: /11 Ocak Pazartesi/ }))
    expect(timeOption('09:00 – 10:00')).toBeInTheDocument()
    expect(screen.queryByRole('radio', { name: /14:00/ })).not.toBeInTheDocument()
  })

  it('tek dersi olan mentörde ders hazır seçili gelir', async () => {
    renderPage({ mentor: { ...MENTOR, courses: [MENTOR.courses[0]] } })
    await screen.findByRole('radio', { name: /10:00/ })
    expect(screen.getByLabelText('Ders')).toHaveValue('1')
  })

  it('boş saat yoksa bilgi verir ve diğer mentörlere yönlendirir (A1)', async () => {
    appointmentApi.getAvailableSlots.mockResolvedValue([])
    renderPage()
    expect(await screen.findByText(/şu anda boş saati yok/)).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Diğer mentörlere bak' })).toBeInTheDocument()
  })

  it('yükleme hatasında mesaj ve "Tekrar dene" gösterir; tekrar deneyince yükler (E2)', async () => {
    const user = userEvent.setup()
    appointmentApi.getAvailableSlots.mockRejectedValueOnce(new ApiError(0, null))
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent(/Sunucuya ulaşılamadı/)

    await user.click(screen.getByRole('button', { name: 'Tekrar dene' }))
    expect(await screen.findByRole('radio', { name: /10:00/ })).toBeInTheDocument()
    expect(appointmentApi.getAvailableSlots).toHaveBeenCalledTimes(2)
  })

  it('öğrencinin aynı saatte aktif randevusu varsa o saat baştan pasiftir (A4, T12)', async () => {
    appointmentApi.listAppointments.mockResolvedValue({
      items: [
        { slot: { id: 77, starts_at: '2027-01-10T11:30:00Z', ends_at: '2027-01-10T12:30:00Z' } },
      ],
      has_more: false,
    })
    renderPage()
    await screen.findByRole('radio', { name: /10:00/ })
    expect(timeOption('14:00 – 15:00')).toBeDisabled()
    expect(screen.getByText('Başka randevun var')).toBeInTheDocument()
    // Gün çipi yalnızca seçilebilir saatleri sayar
    expect(screen.getByRole('button', { name: /10 Ocak Pazar/ })).toHaveTextContent('1 boş saat')
    expect(timeOption('10:00 – 11:00')).toBeEnabled()
  })
})

describe('Adım 1 doğrulama (E3)', () => {
  it('eksik alanlarda Devam düğmesi pasif olmaz; hataları gösterir ve ilk hataya odaklanır', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('radio', { name: /10:00/ })

    const next = screen.getByRole('button', { name: 'Devam' })
    expect(next).toBeEnabled()
    await user.click(next)

    expect(screen.getByText('Bir ders seç.')).toBeInTheDocument()
    expect(screen.getByText('Bir saat seç.')).toBeInTheDocument()
    expect(screen.getByLabelText('Ders')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.getByLabelText('Ders')).toHaveFocus()
    expect(appointmentApi.createAppointment).not.toHaveBeenCalled()
  })

  it('yalnızca saat eksikse ilk seçilebilir saate odaklanır', async () => {
    const user = userEvent.setup()
    renderPage()
    await fillStepOne(user, { time: null })
    await user.click(screen.getByRole('button', { name: 'Devam' }))
    expect(timeOption('10:00 – 11:00')).toHaveFocus()
  })

  it('not sayacı 500 karakter sınırını gösterir', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('radio', { name: /10:00/ })
    const note = screen.getByLabelText(/Mentöre not/)
    expect(note).toHaveAttribute('maxLength', '500')
    await user.type(note, 'Türev')
    expect(screen.getByText('5 / 500')).toBeInTheDocument()
  })
})

describe('Adım 2 ve gönderim', () => {
  async function goToReview(user, note = 'Türev') {
    await fillStepOne(user)
    if (note) await user.type(screen.getByLabelText(/Mentöre not/), note)
    await user.click(screen.getByRole('button', { name: 'Devam' }))
  }

  it('özeti gösterir ve adım başlığına odaklanır', async () => {
    const user = userEvent.setup()
    renderPage()
    await goToReview(user)

    const heading = screen.getByRole('heading', { name: /Adım 2 \/ 2/ })
    expect(heading).toHaveFocus()
    const summary = document.querySelector('.request-summary')
    expect(within(summary).getByText('Zeynep Arslan')).toBeInTheDocument()
    expect(within(summary).getByText('BYM105 · Matematik I')).toBeInTheDocument()
    expect(within(summary).getByText('10 Ocak Pazar')).toBeInTheDocument()
    expect(within(summary).getByText('10:00 – 11:00')).toBeInTheDocument()
    expect(within(summary).getByText('Türev')).toBeInTheDocument()
    // T14: bildirim cümlesi yalnızca bilgi kutusunda, bir kez
    expect(screen.getAllByText(/onayladığında bildirim/)).toHaveLength(1)
  })

  it('"Düzenle" seçimleri koruyarak 1. adıma döner (A2)', async () => {
    const user = userEvent.setup()
    renderPage()
    await goToReview(user)
    await user.click(screen.getByRole('button', { name: 'Düzenle' }))

    expect(screen.getByLabelText('Ders')).toHaveValue('1')
    expect(timeOption('10:00 – 11:00')).toBeChecked()
    expect(screen.getByLabelText(/Mentöre not/)).toHaveValue('Türev')
  })

  it("talebi sözleşmedeki verilerle gönderir ve yeni randevuyla Randevularım'a yönlendirir (T10)", async () => {
    const user = userEvent.setup()
    renderPage()
    await goToReview(user)
    await user.click(screen.getByRole('button', { name: 'Talebi gönder' }))

    expect(appointmentApi.createAppointment).toHaveBeenCalledWith({
      slotId: 1,
      courseId: 1,
      requestNote: 'Türev',
    })
    expect(await screen.findByText('Randevularım sayfası (yeni: 15)')).toBeInTheDocument()
  })

  it('gönderim sürerken düğme "Gönderiliyor…" olur; çift tıklama ikinci istek atmaz (T6)', async () => {
    const user = userEvent.setup()
    let finish
    appointmentApi.createAppointment.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    renderPage()
    await goToReview(user)

    const submit = screen.getByRole('button', { name: 'Talebi gönder' })
    await user.dblClick(submit)
    expect(screen.getByRole('button', { name: 'Gönderiliyor…' })).toBeDisabled()
    expect(appointmentApi.createAppointment).toHaveBeenCalledTimes(1)

    finish(CREATED)
    expect(await screen.findByText(/Randevularım sayfası/)).toBeInTheDocument()
  })

  it('slot dolmuşsa (409) 1. adıma döner, backend mesajını gösterir, saati temizler ve listeyi yeniler (A3)', async () => {
    const user = userEvent.setup()
    appointmentApi.createAppointment.mockRejectedValue(
      new ApiError(409, 'Bu uygunluk aralığı dolu.', { hadToken: true }),
    )
    renderPage()
    await goToReview(user)
    appointmentApi.getAvailableSlots.mockResolvedValue(SLOTS.slice(1))
    await user.click(screen.getByRole('button', { name: 'Talebi gönder' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Bu uygunluk aralığı dolu.')
    expect(screen.getByRole('heading', { name: /Adım 1 \/ 2/ })).toHaveFocus()
    expect(await screen.findByRole('radio', { name: /14:00/ })).not.toBeChecked()
    expect(screen.queryByRole('radio', { name: /10:00/ })).not.toBeInTheDocument()
    expect(screen.getByLabelText('Ders')).toHaveValue('1') // ders ve not korunur
    expect(screen.getByLabelText(/Mentöre not/)).toHaveValue('Türev')
    expect(appointmentApi.getAvailableSlots).toHaveBeenCalledTimes(2)
  })

  it('ağ hatasında 2. adımda kalır, hata gösterir ve tekrar göndermeye izin verir (E2)', async () => {
    const user = userEvent.setup()
    appointmentApi.createAppointment.mockRejectedValueOnce(new ApiError(0, null))
    renderPage()
    await goToReview(user)
    await user.click(screen.getByRole('button', { name: 'Talebi gönder' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(/Sunucuya ulaşılamadı/)
    await user.click(screen.getByRole('button', { name: 'Talebi gönder' }))
    expect(await screen.findByText(/Randevularım sayfası/)).toBeInTheDocument()
  })

  it('kullanıcı notunu HTML olarak değil düz metin olarak gösterir (XSS)', async () => {
    const user = userEvent.setup()
    renderPage()
    await goToReview(user, '<img src=x onerror=alert(1)>')
    expect(screen.getByText('<img src=x onerror=alert(1)>')).toBeInTheDocument()
    expect(document.querySelector('img')).toBeNull()
  })
})

describe('adım göstergesi ve mentör özeti', () => {
  const steps = () =>
    within(screen.getByRole('list', { name: 'Talep adımları' })).getAllByRole('listitem')

  it('üç adımı gösterir; ilk adım geçerli adım olarak işaretlidir', async () => {
    renderPage()
    await screen.findByRole('radio', { name: /10:00/ })
    expect(steps().map((item) => item.textContent)).toEqual([
      '1Ders ve saat seç',
      '2Kontrol et ve gönder',
      '3Mentör onaylar',
    ])
    expect(steps()[0]).toHaveAttribute('aria-current', 'step')
    expect(steps()[1]).not.toHaveAttribute('aria-current')
  })

  it('2. adımda ilk adım tamamlanmış, ikincisi geçerli olur', async () => {
    const user = userEvent.setup()
    renderPage()
    await fillStepOne(user)
    await user.click(screen.getByRole('button', { name: 'Devam' }))
    expect(steps()[0]).toHaveAttribute('data-state', 'done')
    expect(steps()[0]).toHaveTextContent('✓')
    expect(steps()[1]).toHaveAttribute('aria-current', 'step')
    expect(steps()[2]).toHaveAttribute('data-state', 'upcoming')
  })

  it('mentör kartında baş harfli avatar gizli, ad başlık olarak okunur', async () => {
    renderPage()
    const aside = screen.getByRole('complementary', { name: 'Mentör' })
    expect(within(aside).getByRole('heading', { name: 'Zeynep Arslan' })).toBeInTheDocument()
    expect(aside.querySelector('.avatar')).toHaveAttribute('aria-hidden', 'true')
    expect(aside.querySelector('.avatar')).toHaveTextContent('ZA')
    await screen.findByRole('radio', { name: /10:00/ })
  })
})
