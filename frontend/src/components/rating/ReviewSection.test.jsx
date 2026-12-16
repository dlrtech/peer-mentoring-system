// Randevularım kartındaki değerlendirme bölümü (Faz 5, sorumlu: Berat).
// Servis sahte; düğme, form doğrulaması, gönderim, hata ve klavye odağı denenir.

import { render, screen } from '@testing-library/react'
import { useState } from 'react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../services/api.js'
import * as appointmentApi from '../../services/appointmentApi.js'
import ReviewSection from './ReviewSection.jsx'

vi.mock('../../services/appointmentApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  createReview: vi.fn(),
  getAppointment: vi.fn(),
}))

const appointment = (overrides = {}) => ({
  id: 97,
  status: 'completed',
  my_role: 'mentee',
  my_rating: null,
  allowed_actions: ['review'],
  mentor: { id: 102, full_name: 'Zeynep Arslan' },
  ...overrides,
})

function renderSection(item = appointment()) {
  const onReviewed = vi.fn()
  render(<ReviewSection appointment={item} onReviewed={onReviewed} />)
  return onReviewed
}

const openForm = (user) => user.click(screen.getByRole('button', { name: 'Değerlendir' }))
const submit = (user) => user.click(screen.getByRole('button', { name: 'Değerlendirmeyi gönder' }))

beforeEach(() => {
  appointmentApi.createReview.mockReset()
  appointmentApi.getAppointment.mockReset()
})

describe('ne gösterilir', () => {
  it('tamamlanmış ve puanlanmamış randevuda "Değerlendir" düğmesi', () => {
    renderSection()
    expect(screen.getByRole('button', { name: 'Değerlendir' })).toBeInTheDocument()
  })

  it('puanlanmış randevuda verilen puan, düğme yok', () => {
    renderSection(appointment({ my_rating: 4, allowed_actions: [] }))
    expect(screen.getByText('Değerlendirdin:').parentElement).toHaveTextContent(
      /^Değerlendirdin:\s*5 üzerinden\s*4, Faydalı$/,
    )
    expect(screen.queryByRole('button', { name: 'Değerlendir' })).not.toBeInTheDocument()
  })

  it('iptal edilmiş randevuda kısa açıklama', () => {
    renderSection(appointment({ status: 'cancelled', allowed_actions: [] }))
    expect(screen.getByText('İptal edilen randevu değerlendirilemez.')).toBeInTheDocument()
  })

  it.each(['pending', 'approved', 'rejected'])('%s randevuda hiçbir şey çizilmez', (status) => {
    const { container } = render(
      <ReviewSection
        appointment={appointment({ status, allowed_actions: [] })}
        onReviewed={vi.fn()}
      />,
    )
    expect(container).toBeEmptyDOMElement()
  })

  it('"review" varsa onaylı randevuda da düğme çıkar (mentör hesabı kapalı)', () => {
    renderSection(appointment({ status: 'approved', allowed_actions: ['review'] }))
    expect(screen.getByRole('button', { name: 'Değerlendir' })).toBeInTheDocument()
  })
})

describe('form', () => {
  it('açılınca odak ilk yıldızda; ok tuşu puanı değiştirir ve anlamı gösterilir', async () => {
    const user = userEvent.setup()
    renderSection()
    await openForm(user)
    expect(screen.getByRole('radio', { name: '1 yıldız: Hiç faydalı olmadı' })).toHaveFocus()
    await user.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}')
    expect(screen.getByRole('radio', { name: '4 yıldız: Faydalı' })).toBeChecked()
    expect(screen.getByText('4, Faydalı')).toBeInTheDocument()
  })

  it('puan seçilmeden gönderilmez; hata yazar', async () => {
    const user = userEvent.setup()
    renderSection()
    await openForm(user)
    await submit(user)
    expect(screen.getByText('Göndermek için bir puan seç.')).toBeInTheDocument()
    expect(appointmentApi.createReview).not.toHaveBeenCalled()
  })

  it('puan ve yorumu gönderir; başarıda güncel randevuyla geri çağırır', async () => {
    appointmentApi.createReview.mockResolvedValue({ id: 1, appointment_id: 97, rating: 5 })
    const user = userEvent.setup()
    const onReviewed = renderSection()
    await openForm(user)
    await user.click(screen.getByRole('radio', { name: '5 yıldız: Çok faydalı' }))
    await user.type(screen.getByLabelText('Yorumun (isteğe bağlı)'), 'Teşekkürler')
    expect(screen.getByText('11 / 1000')).toBeInTheDocument()
    await submit(user)
    expect(appointmentApi.createReview).toHaveBeenCalledWith(97, {
      rating: 5,
      comment: 'Teşekkürler',
    })
    expect(onReviewed).toHaveBeenCalledWith(expect.objectContaining({ id: 97, my_rating: 5 }))
  })

  it('göndermeden önce değiştirilemeyeceğini söyler', async () => {
    const user = userEvent.setup()
    renderSection()
    await openForm(user)
    expect(
      screen.getByText('Gönderdikten sonra puanını ve yorumunu değiştiremez ya da silemezsin.'),
    ).toBeInTheDocument()
  })

  it('backend hatasını Türkçe metniyle gösterir, form açık kalır', async () => {
    appointmentApi.createReview.mockRejectedValue(
      new ApiError(409, 'Bu randevu için zaten değerlendirme yaptın.', { hadToken: true }),
    )
    const user = userEvent.setup()
    const onReviewed = renderSection()
    await openForm(user)
    await user.click(screen.getByRole('radio', { name: '3 yıldız: İdare eder' }))
    await submit(user)
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Bu randevu için zaten değerlendirme yaptın.',
    )
    expect(onReviewed).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Değerlendirmeyi gönder' })).toBeEnabled()
  })

  it('409 "zaten değerlendirildi": randevu yeniden alınır, kart "Değerlendirdin" olur', async () => {
    appointmentApi.createReview.mockRejectedValue(
      new ApiError(409, 'Bu randevu zaten değerlendirildi.', { hadToken: true }),
    )
    const fresh = appointment({ my_rating: 5, allowed_actions: [] })
    appointmentApi.getAppointment.mockResolvedValue(fresh)
    const user = userEvent.setup()
    const onReviewed = renderSection()
    await openForm(user)
    await user.click(screen.getByRole('radio', { name: '3 yıldız: İdare eder' }))
    await submit(user)
    await vi.waitFor(() =>
      expect(onReviewed).toHaveBeenCalledWith(fresh, { alreadyReviewed: true }),
    )
    expect(appointmentApi.getAppointment).toHaveBeenCalledWith(97)
    expect(screen.queryByRole('button', { name: 'Değerlendirmeyi gönder' })).not.toBeInTheDocument()
  })

  it('409 ama puan hâlâ boşsa (henüz açık değil) form ve hata kalır', async () => {
    appointmentApi.createReview.mockRejectedValue(
      new ApiError(409, 'Randevu henüz değerlendirmeye açık değil.', { hadToken: true }),
    )
    appointmentApi.getAppointment.mockResolvedValue(appointment())
    const user = userEvent.setup()
    const onReviewed = renderSection()
    await openForm(user)
    await user.click(screen.getByRole('radio', { name: '3 yıldız: İdare eder' }))
    await submit(user)
    expect(await screen.findByRole('alert')).toHaveTextContent('henüz değerlendirmeye açık değil')
    expect(onReviewed).not.toHaveBeenCalled()
  })

  it('"Vazgeç" formu kapatır, odak "Değerlendir" düğmesine döner', async () => {
    const user = userEvent.setup()
    renderSection()
    await openForm(user)
    await user.click(screen.getByRole('button', { name: 'Vazgeç' }))
    expect(screen.getByRole('button', { name: 'Değerlendir' })).toHaveFocus()
  })

  // Randevularım listeyi güncelleyince form kaybolur; odak body'ye düşmemeli (klavye/ekran okuyucu).
  it('gönderilince odak verilen puana geçer', async () => {
    appointmentApi.createReview.mockResolvedValue({ id: 1, appointment_id: 97, rating: 4 })
    function Page() {
      const [item, setItem] = useState(appointment())
      return <ReviewSection appointment={item} onReviewed={setItem} />
    }
    const user = userEvent.setup()
    render(<Page />)
    await openForm(user)
    await user.keyboard('{ArrowRight}{ArrowRight}{ArrowRight}')
    await submit(user)
    expect(await screen.findByText('Değerlendirdin:')).toBeInTheDocument()
    expect(screen.getByText('Değerlendirdin:').closest('p')).toHaveFocus()
  })
})
