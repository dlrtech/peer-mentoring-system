// MyAppointments sayfası ve AppointmentCard testleri (UC-4, sorumlu: Berat).
// Servis katmanı sahte (vi.mock); liste, filtre, sayfalama, iptal ve T10 bildirimi denenir.

import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter, Route, Routes } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../services/api.js'
import * as appointmentApi from '../services/appointmentApi.js'
import * as messageApi from '../services/messageApi.js'
import MyAppointments from './MyAppointments.jsx'

vi.mock('../services/appointmentApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  listAppointments: vi.fn(),
  cancelAppointment: vi.fn(),
  createReview: vi.fn(),
  getAppointment: vi.fn(),
}))

// "⋯" menüsü (Şikâyet et / Engelle) servisi de sahte; ayrıntılı testleri SafetyActions.test.jsx'te.
vi.mock('../services/messageApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  listAllMessages: vi.fn(),
}))

vi.mock('../services/safetyApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  listBlocks: vi.fn().mockResolvedValue({ items: [] }),
  listComplaints: vi.fn().mockResolvedValue({ items: [] }),
}))

const ME = { id: 1, full_name: 'Ayşe Yılmaz' }

function appointment(id, status, overrides = {}) {
  return {
    id,
    status,
    request_note: null,
    // Türkiye saati: 10 Ocak Pazar 10:00 – 11:00
    slot: { id: id, starts_at: '2027-01-10T07:00:00Z', ends_at: '2027-01-10T08:00:00Z' },
    course: { id: 1, code: 'BYM105', name: 'Matematik I' },
    mentor: { id: 102, full_name: 'Zeynep Arslan' },
    mentee: ME,
    my_role: 'mentee',
    allowed_actions: [],
    cancelled_by_user_id: null,
    ...overrides,
  }
}

// Faz 5 kuralı: backend "message" iznini yalnız onaylı randevuda verir.
const PENDING = appointment(15, 'pending', {
  request_note: 'Türev',
  allowed_actions: ['cancel'],
})
const APPROVED = appointment(16, 'approved', { allowed_actions: ['cancel', 'message'] })
const REJECTED = appointment(17, 'rejected')

const page = (items, hasMore = false) => ({ items, limit: 20, offset: 0, has_more: hasMore })

function renderPage(state = null) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/randevularim', state }]}>
      <Routes>
        <Route path="/randevularim" element={<MyAppointments />} />
      </Routes>
    </MemoryRouter>,
  )
}

const cards = () => screen.getAllByRole('article')

beforeEach(() => {
  appointmentApi.listAppointments.mockResolvedValue(page([PENDING, APPROVED, REJECTED]))
})

describe('liste', () => {
  it('öğrenci randevularını ister; tarih, saat, ders, mentör ve durumu gösterir', async () => {
    renderPage()
    expect(screen.getByText('Randevular yükleniyor…')).toBeInTheDocument()
    expect(await screen.findAllByRole('article')).toHaveLength(3)

    expect(appointmentApi.listAppointments).toHaveBeenCalledWith(
      { role: 'mentee', statuses: [], limit: 20, offset: 0 },
      expect.any(Object),
    )
    const first = within(cards()[0])
    expect(first.getByRole('heading')).toHaveTextContent('10 Ocak Pazar · 10:00 – 11:00')
    expect(first.getByText('BYM105 · Matematik I · Zeynep Arslan')).toBeInTheDocument()
    expect(first.getByText('Onay Bekliyor')).toBeInTheDocument()
    expect(first.getByText('Notun: Türev')).toBeInTheDocument()
  })

  it('durumu renk + ikon + metinle gösterir; ikon ekran okuyucudan gizlidir (T8)', async () => {
    renderPage()
    await screen.findAllByRole('article')
    const badge = within(cards()[1]).getByText('Onaylandı').closest('.status-badge')
    expect(badge).toHaveClass('status-approved')
    expect(badge.querySelector('[aria-hidden="true"]')).toHaveTextContent('✓')
  })

  it('iptal düğmesini yalnızca allowed_actions izin verirse gösterir; mesajlar yalnız onaylıda', async () => {
    renderPage()
    await screen.findAllByRole('article')
    expect(within(cards()[0]).getByRole('button', { name: 'Talebi iptal et' })).toBeInTheDocument()
    expect(
      within(cards()[1]).getByRole('button', { name: 'Randevuyu iptal et' }),
    ).toBeInTheDocument()
    expect(within(cards()[2]).queryByRole('button', { name: /iptal/i })).not.toBeInTheDocument()
    expect(within(cards()[0]).queryByRole('button', { name: 'Mesajlar' })).not.toBeInTheDocument()
    expect(within(cards()[1]).getByRole('button', { name: 'Mesajlar' })).toBeInTheDocument()
    expect(within(cards()[2]).queryByRole('button', { name: 'Mesajlar' })).not.toBeInTheDocument()
  })

  it('"Yeni mesaj" bildiriminden gelindiyse o randevunun mesajları açık gelir', async () => {
    messageApi.listAllMessages.mockResolvedValue({ items: [], hasMore: false })
    renderPage({ openMessagesFor: APPROVED.id })
    await screen.findAllByRole('article')
    expect(within(cards()[1]).getByRole('button', { name: 'Mesajları gizle' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    expect(within(cards()[1]).getByRole('button', { name: 'Mesajları gizle' })).toHaveFocus()
  })

  it('iptal edilen randevuda kimin iptal ettiğini yazar', async () => {
    appointmentApi.listAppointments.mockResolvedValue(
      page([
        appointment(20, 'cancelled', { cancelled_by_user_id: ME.id }),
        appointment(21, 'cancelled', { cancelled_by_user_id: 102 }),
      ]),
    )
    renderPage()
    expect(await screen.findByText('Sen iptal ettin.')).toBeInTheDocument()
    expect(screen.getByText('Mentör iptal etti.')).toBeInTheDocument()
  })

  it('hiç randevu yoksa boş durum ve "Mentör ara" bağlantısı gösterir', async () => {
    appointmentApi.listAppointments.mockResolvedValue(page([]))
    renderPage()
    expect(await screen.findByText('Henüz randevun yok.')).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Mentör ara' })).toHaveAttribute(
      'href',
      '/mentor/search',
    )
  })

  it('yükleme hatasında mesaj ve "Tekrar dene" gösterir', async () => {
    const user = userEvent.setup()
    appointmentApi.listAppointments.mockRejectedValueOnce(new ApiError(0, null))
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent(/Sunucuya ulaşılamadı/)

    await user.click(screen.getByRole('button', { name: 'Tekrar dene' }))
    expect(await screen.findAllByRole('article')).toHaveLength(3)
  })

  it('kullanıcı notunu düz metin olarak gösterir (XSS)', async () => {
    appointmentApi.listAppointments.mockResolvedValue(
      page([appointment(30, 'pending', { request_note: '<img src=x onerror=alert(1)>' })]),
    )
    renderPage()
    expect(await screen.findByText('Notun: <img src=x onerror=alert(1)>')).toBeInTheDocument()
    expect(document.querySelector('img')).toBeNull()
  })
})

describe('filtre ve sayfalama', () => {
  it('filtre seçilince o durumları ister ve boşsa filtreye özel mesaj gösterir', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findAllByRole('article')

    appointmentApi.listAppointments.mockResolvedValue(page([]))
    await user.click(screen.getByRole('button', { name: 'Onay Bekliyor' }))

    expect(screen.getByRole('button', { name: 'Onay Bekliyor' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(await screen.findByText('Onay bekleyen randevun yok.')).toBeInTheDocument()
    expect(appointmentApi.listAppointments).toHaveBeenLastCalledWith(
      { role: 'mentee', statuses: ['pending'], limit: 20, offset: 0 },
      expect.any(Object),
    )
  })

  it('"Geçmiş" filtresi reddedilen, iptal edilen ve tamamlanan randevuları ister', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findAllByRole('article')
    await user.click(screen.getByRole('button', { name: 'Geçmiş' }))
    expect(appointmentApi.listAppointments).toHaveBeenLastCalledWith(
      expect.objectContaining({ statuses: ['rejected', 'cancelled', 'completed'] }),
      expect.any(Object),
    )
  })

  it('has_more true ise "Daha fazla göster" sonraki sayfayı listeye ekler', async () => {
    const user = userEvent.setup()
    appointmentApi.listAppointments.mockResolvedValueOnce(page([PENDING], true))
    appointmentApi.listAppointments.mockResolvedValueOnce(page([APPROVED], false))
    renderPage()
    await screen.findAllByRole('article')

    await user.click(screen.getByRole('button', { name: 'Daha fazla göster' }))
    expect(await screen.findByText('Randevuyu iptal et')).toBeInTheDocument()
    expect(cards()).toHaveLength(2)
    expect(appointmentApi.listAppointments).toHaveBeenLastCalledWith(
      expect.objectContaining({ offset: 20 }),
      expect.any(Object),
    )
    expect(screen.queryByRole('button', { name: 'Daha fazla göster' })).not.toBeInTheDocument()
  })
})

describe('değerlendirme duyurusu', () => {
  const COMPLETED = appointment(18, 'completed', { allowed_actions: ['review'], my_rating: null })

  async function submitReview(user) {
    appointmentApi.listAppointments.mockResolvedValue(page([COMPLETED]))
    renderPage()
    await user.click(await screen.findByRole('button', { name: 'Değerlendir' }))
    await user.click(screen.getByRole('radio', { name: '4 yıldız: Faydalı' }))
    await user.click(screen.getByRole('button', { name: 'Değerlendirmeyi gönder' }))
  }

  it('başarıda "Değerlendirmen gönderildi" duyurulur', async () => {
    appointmentApi.createReview.mockResolvedValue({ id: 1, rating: 4 })
    await submitReview(userEvent.setup())
    expect(await screen.findByText('Değerlendirmen gönderildi. Teşekkürler!')).toBeInTheDocument()
  })

  it('409 sonrası kart yenilenir, ama "gönderildi" denmez: "zaten değerlendirilmiş" duyurulur', async () => {
    appointmentApi.createReview.mockRejectedValue(
      new ApiError(409, 'Bu randevu zaten değerlendirildi.'),
    )
    appointmentApi.getAppointment.mockResolvedValue({
      ...COMPLETED,
      my_rating: 5,
      allowed_actions: [],
    })
    await submitReview(userEvent.setup())
    expect(await screen.findByText('Bu randevu zaten değerlendirilmiş.')).toBeInTheDocument()
    expect(screen.queryByText('Değerlendirmen gönderildi. Teşekkürler!')).not.toBeInTheDocument()
    expect(screen.getByText('Değerlendirdin:')).toBeInTheDocument()
  })
})

describe('iptal', () => {
  it('önce onay sorar ve odağı "Vazgeç"e taşır; "Vazgeç" istek göndermez, odak geri döner', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findAllByRole('article')

    await user.click(screen.getByRole('button', { name: 'Talebi iptal et' }))
    expect(screen.getByText(/emin misin\? Bu işlem geri alınamaz/)).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Vazgeç' })).toHaveFocus() // odak kaybolmaz
    await user.click(screen.getByRole('button', { name: 'Vazgeç' }))

    expect(appointmentApi.cancelAppointment).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Talebi iptal et' })).toHaveFocus()
  })

  it('onaylanınca iptal eder, kartı günceller ve duyurur', async () => {
    const user = userEvent.setup()
    appointmentApi.cancelAppointment.mockResolvedValue({
      ...PENDING,
      status: 'cancelled',
      cancelled_by_user_id: ME.id,
      allowed_actions: [],
    })
    renderPage()
    await screen.findAllByRole('article')

    await user.click(screen.getByRole('button', { name: 'Talebi iptal et' }))
    await user.click(screen.getByRole('button', { name: 'Evet, iptal et' }))

    expect(appointmentApi.cancelAppointment).toHaveBeenCalledWith(15)
    const first = within(cards()[0])
    expect(await first.findByText('İptal Edildi')).toBeInTheDocument()
    expect(first.getByText('Sen iptal ettin.')).toBeInTheDocument()
    expect(first.queryByRole('button', { name: /iptal/i })).not.toBeInTheDocument()
    expect(screen.getByText('Randevu iptal edildi.')).toBeInTheDocument()
  })

  it('iptal başarısız olursa backend mesajını kartın içinde gösterir', async () => {
    const user = userEvent.setup()
    appointmentApi.cancelAppointment.mockRejectedValue(
      new ApiError(409, 'Başlamış veya geçmiş randevu iptal edilemez.'),
    )
    renderPage()
    await screen.findAllByRole('article')

    await user.click(screen.getByRole('button', { name: 'Randevuyu iptal et' }))
    await user.click(screen.getByRole('button', { name: 'Evet, iptal et' }))

    expect(await within(cards()[1]).findByRole('alert')).toHaveTextContent(
      'Başlamış veya geçmiş randevu iptal edilemez.',
    )
  })
})

describe('talep sonrası (T10)', () => {
  it('başarı bildirimini gösterir, odaklar ve yeni kartı vurgular', async () => {
    renderPage({ createdId: 15 })
    const notice = screen.getByText(/Talebin gönderildi/)
    expect(notice).toHaveFocus()
    await screen.findAllByRole('article')
    expect(cards()[0]).toHaveAttribute('data-highlighted', 'true')
    expect(cards()[1]).not.toHaveAttribute('data-highlighted')
  })

  it('doğrudan açılınca bildirim göstermez', async () => {
    renderPage()
    await screen.findAllByRole('article')
    expect(screen.queryByText(/Talebin gönderildi/)).not.toBeInTheDocument()
  })
})

describe('takvim yaprağı', () => {
  it('kartta Türkiye saatine göre gün ve ayı gösterir, ekran okuyucudan gizler', async () => {
    appointmentApi.listAppointments.mockResolvedValue(page([APPROVED]))
    renderPage()
    const [card] = await screen.findAllByRole('article')
    const leaf = card.querySelector('.date-leaf')
    expect(leaf).toHaveAttribute('aria-hidden', 'true')
    expect(leaf).toHaveAttribute('data-status', 'approved')
    expect(leaf).toHaveTextContent('Oca10Paz')
  })
})
