// "⋯" menüsü testleri: Şikâyet et / Engelle (UC-4, sorumlu: Berat).
// Randevularım sayfası üzerinden denenir; böylece kayıtların yüklenmesi (useSafetyRecords),
// kart ve menü birlikte çalışır. Servisler sahte (vi.mock).

import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import MyAppointments from '../../pages/MyAppointments.jsx'
import { ApiError } from '../../services/api.js'
import * as appointmentApi from '../../services/appointmentApi.js'
import * as safetyApi from '../../services/safetyApi.js'

vi.mock('../../services/appointmentApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  listAppointments: vi.fn(),
}))

vi.mock('../../services/safetyApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  listBlocks: vi.fn(),
  listComplaints: vi.fn(),
  blockByAppointment: vi.fn(),
  unblock: vi.fn(),
  createComplaint: vi.fn(),
}))

const ME = { id: 1, full_name: 'Ayşe Yılmaz' }
const ZEYNEP = { id: 102, full_name: 'Zeynep Arslan', mentor_id: 2 }
const CAN = { id: 103, full_name: 'Can Demir', mentor_id: 3 }

function appointment(id, status, mentor = ZEYNEP) {
  return {
    id,
    status,
    request_note: null,
    slot: { id, starts_at: '2027-01-10T07:00:00Z', ends_at: '2027-01-10T08:00:00Z' },
    course: { id: 1, code: 'BYM105', name: 'Matematik I' },
    mentor,
    mentee: ME,
    my_role: 'mentee',
    allowed_actions: [],
    cancelled_by_user_id: null,
  }
}

// İki randevu Zeynep'le (biri reddedilmiş), biri Can'la.
const ITEMS = [
  appointment(15, 'pending'),
  appointment(16, 'rejected'),
  appointment(17, 'approved', CAN),
]

const COMPLAINT = {
  id: 3,
  appointment_id: 15,
  reported_user: { id: 102, full_name: 'Zeynep Arslan' },
  category: 'no_show',
  description: 'Seansa hiç gelmedi.',
  status: 'open',
  created_at: '2026-12-09T15:05:00Z',
}

beforeEach(() => {
  appointmentApi.listAppointments.mockResolvedValue({
    items: ITEMS,
    limit: 20,
    offset: 0,
    has_more: false,
  })
  safetyApi.listBlocks.mockResolvedValue({ items: [] })
  safetyApi.listComplaints.mockResolvedValue({ items: [] })
})

async function renderPage() {
  const user = userEvent.setup()
  render(
    <MemoryRouter>
      <MyAppointments />
    </MemoryRouter>,
  )
  await screen.findAllByRole('article')
  return user
}

const card = (index) => within(screen.getAllByRole('article')[index])
const toggle = (index, name = 'Zeynep Arslan') =>
  card(index).getByRole('button', { name: `Diğer işlemler: ${name}` })

describe('menü', () => {
  it('her kartta, reddedilmiş randevuda da görünür; kapalı başlar', async () => {
    await renderPage()
    expect(toggle(0)).toHaveAttribute('aria-expanded', 'false')
    expect(toggle(1)).toBeInTheDocument() // reddedilmiş randevu: seansın bitmesi beklenmez
    expect(toggle(2, 'Can Demir')).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Engelle' })).not.toBeInTheDocument()
  })

  it('açılınca iki seçenek gösterir ve odak ilk seçeneğe geçer; Esc kapatıp odağı geri verir', async () => {
    const user = await renderPage()
    await user.click(toggle(0))

    expect(toggle(0)).toHaveAttribute('aria-expanded', 'true')
    const menu = card(0).getByRole('group', { name: 'Diğer işlemler' })
    expect(within(menu).getByRole('button', { name: 'Şikâyet et' })).toHaveFocus()
    expect(within(menu).getByRole('button', { name: 'Engelle' })).toBeInTheDocument()

    await user.keyboard('{Escape}')
    expect(card(0).queryByRole('group', { name: 'Diğer işlemler' })).not.toBeInTheDocument()
    expect(toggle(0)).toHaveFocus()
  })
})

describe('engelle', () => {
  it('önce sonucu açıkça söyleyen onay ister; odak "Vazgeç"te', async () => {
    const user = await renderPage()
    await user.click(toggle(0))
    await user.click(card(0).getByRole('button', { name: 'Engelle' }))

    const confirm = card(0).getByRole('group', { name: 'Engelleme onayı' })
    expect(confirm).toHaveTextContent(
      'Engellersen Zeynep Arslan ile aranızda yeni randevu veya mesaj oluşturulamaz ve mentör aramada görünmez.',
    )
    expect(within(confirm).getByRole('button', { name: 'Vazgeç' })).toHaveFocus()

    await user.click(within(confirm).getByRole('button', { name: 'Vazgeç' }))
    expect(safetyApi.blockByAppointment).not.toHaveBeenCalled()
    expect(toggle(0)).toHaveFocus()
  })

  it('onaylanınca randevu kimliğiyle engeller; aynı kişinin tüm kartlarında görünür ve duyurulur', async () => {
    safetyApi.blockByAppointment.mockResolvedValue({ user: ZEYNEP, created_at: '2026-12-09' })
    const user = await renderPage()
    await user.click(toggle(0))
    await user.click(card(0).getByRole('button', { name: 'Engelle' }))
    await user.click(card(0).getByRole('button', { name: 'Evet, engelle' }))

    expect(safetyApi.blockByAppointment).toHaveBeenCalledWith(15)
    expect(card(0).getByText('Zeynep Arslan engellendi.')).toBeInTheDocument()
    expect(card(1).getByText('Zeynep Arslan engellendi.')).toBeInTheDocument()
    expect(card(2).queryByText(/engellendi/)).not.toBeInTheDocument() // Can etkilenmez
    expect(screen.getByRole('status', { hidden: true })).toHaveTextContent(
      'Zeynep Arslan engellendi.',
    )
    expect(toggle(0)).toHaveFocus()

    await user.click(toggle(1))
    expect(card(1).getByRole('button', { name: 'Engeli kaldır' })).toBeInTheDocument()
  })

  it('engellenmiş kişide "Engeli kaldır" ile engeli kullanıcı kimliğiyle kaldırır', async () => {
    safetyApi.listBlocks.mockResolvedValue({ items: [{ user: ZEYNEP, created_at: '2026-12-09' }] })
    safetyApi.unblock.mockResolvedValue(null)
    const user = await renderPage()
    expect(await card(0).findByText('Zeynep Arslan engellendi.')).toBeInTheDocument()

    await user.click(toggle(0))
    await user.click(card(0).getByRole('button', { name: 'Engeli kaldır' }))

    expect(safetyApi.unblock).toHaveBeenCalledWith(102)
    expect(card(0).queryByText('Zeynep Arslan engellendi.')).not.toBeInTheDocument()
    expect(screen.getByText('Zeynep Arslan için engel kaldırıldı.')).toBeInTheDocument()
  })

  it('karşı taraf öğrenciyse "aramada görünmez" demez (yalnız mentör aramada listelenir)', async () => {
    const asMentor = {
      ...appointment(40, 'pending'),
      mentor: ME,
      mentee: { id: 9, full_name: 'Mehmet Kaya' },
      my_role: 'mentor',
    }
    appointmentApi.listAppointments.mockResolvedValue({
      items: [asMentor],
      limit: 20,
      offset: 0,
      has_more: false,
    })
    const user = await renderPage()
    await user.click(toggle(0, 'Mehmet Kaya'))
    await user.click(card(0).getByRole('button', { name: 'Engelle' }))
    const confirm = card(0).getByRole('group', { name: 'Engelleme onayı' })
    expect(confirm).toHaveTextContent(
      'Mehmet Kaya ile aranızda yeni randevu veya mesaj oluşturulamaz. Mevcut',
    )
    expect(confirm).not.toHaveTextContent('aramada')
  })

  it('sunucu hatasını kartın içinde gösterir', async () => {
    safetyApi.blockByAppointment.mockRejectedValue(
      new ApiError(409, 'Bu kullanıcı zaten engellenmiş.'),
    )
    const user = await renderPage()
    await user.click(toggle(0))
    await user.click(card(0).getByRole('button', { name: 'Engelle' }))
    await user.click(card(0).getByRole('button', { name: 'Evet, engelle' }))

    expect(card(0).getByRole('alert')).toHaveTextContent('Bu kullanıcı zaten engellenmiş.')
    expect(card(0).getByRole('group', { name: 'Engelleme onayı' })).toBeInTheDocument()
  })
})

describe('şikâyet et', () => {
  async function openForm(user) {
    await user.click(toggle(0))
    await user.click(card(0).getByRole('button', { name: 'Şikâyet et' }))
    return within(card(0).getByRole('form', { name: 'Zeynep Arslan hakkında şikâyet' }))
  }

  it('form açılınca odak "Neden"e geçer; karşı tarafa gösterilmediği yazılır', async () => {
    const user = await renderPage()
    const form = await openForm(user)
    expect(form.getByLabelText('Neden')).toHaveFocus()
    expect(form.getByText(/karşı tarafa gösterilmez/)).toBeInTheDocument()
    expect(form.getAllByRole('option').map((option) => option.textContent)).toEqual([
      'Neden seç',
      'Hakaret / taciz',
      'Uygunsuz içerik',
      'Seansa gelmedi',
      'İstenmeyen mesaj (spam)',
      'Diğer',
    ])
  })

  it('eksik alanlarda göndermez, hatayı alana bağlar ve ilk hatalı alanı odaklar', async () => {
    const user = await renderPage()
    const form = await openForm(user)

    await user.click(form.getByRole('button', { name: 'Şikâyeti gönder' }))
    expect(safetyApi.createComplaint).not.toHaveBeenCalled()
    expect(form.getByLabelText('Neden')).toHaveFocus()
    expect(form.getByLabelText('Neden')).toHaveAttribute('aria-invalid', 'true')
    expect(form.getByLabelText('Neden')).toHaveAccessibleDescription('Bir neden seç.')

    await user.selectOptions(form.getByLabelText('Neden'), 'no_show')
    await user.type(form.getByLabelText('Açıklama'), '   kısa   ')
    await user.click(form.getByRole('button', { name: 'Şikâyeti gönder' }))
    expect(form.getByLabelText('Açıklama')).toHaveFocus()
    expect(form.getByText('Açıklama en az 10 karakter olmalı.')).toBeInTheDocument()
    expect(form.getByText('4 / 2000 · en az 10 karakter')).toBeInTheDocument() // boşluk sayılmaz
  })

  it('gönderir; kodu kartta gösterir, duyurur ve "Şikâyet et"i bir daha sunmaz', async () => {
    safetyApi.createComplaint.mockResolvedValue(COMPLAINT)
    const user = await renderPage()
    const form = await openForm(user)
    await user.selectOptions(form.getByLabelText('Neden'), 'no_show')
    await user.type(form.getByLabelText('Açıklama'), 'Seansa hiç gelmedi.')
    await user.click(form.getByRole('button', { name: 'Şikâyeti gönder' }))

    expect(safetyApi.createComplaint).toHaveBeenCalledWith(15, {
      category: 'no_show',
      description: 'Seansa hiç gelmedi.',
    })
    expect(
      card(0).getByText('Şikâyetin alındı · SK-2026-0003. Yetkili bir admin inceleyecek.'),
    ).toBeInTheDocument()
    expect(screen.getByText('Şikâyetin alındı. Kodun: SK-2026-0003.')).toBeInTheDocument()

    await user.click(toggle(0))
    expect(card(0).queryByRole('button', { name: 'Şikâyet et' })).not.toBeInTheDocument()
    expect(card(0).getByRole('button', { name: 'Engelle' })).toBeInTheDocument()
  })

  it('daha önce açılmış şikâyeti yüklenince gösterir; şikâyet randevuya bağlıdır', async () => {
    safetyApi.listComplaints.mockResolvedValue({ items: [COMPLAINT] })
    const user = await renderPage()
    expect(await card(0).findByText(/SK-2026-0003/)).toBeInTheDocument()
    expect(card(1).queryByText(/SK-/)).not.toBeInTheDocument() // aynı kişi, başka randevu

    await user.click(toggle(1))
    expect(card(1).getByRole('button', { name: 'Şikâyet et' })).toBeInTheDocument()
  })

  it('sunucu reddederse mesajı gösterir ve formu açık bırakır', async () => {
    safetyApi.createComplaint.mockRejectedValue(
      new ApiError(409, 'Bu randevu için zaten şikâyet oluşturdunuz.'),
    )
    const user = await renderPage()
    const form = await openForm(user)
    await user.selectOptions(form.getByLabelText('Neden'), 'other')
    await user.type(form.getByLabelText('Açıklama'), 'Uygunsuz davranış.')
    await user.click(form.getByRole('button', { name: 'Şikâyeti gönder' }))

    expect(card(0).getByRole('alert')).toHaveTextContent(
      'Bu randevu için zaten şikâyet oluşturdunuz.',
    )
    expect(form.getByLabelText('Açıklama')).toHaveValue('Uygunsuz davranış.')
  })
})

describe('dayanıklılık', () => {
  it('engel/şikâyet kayıtları yüklenemezse randevu listesi ve menü yine çalışır', async () => {
    safetyApi.listBlocks.mockRejectedValue(new ApiError(0, null))
    const user = await renderPage()
    expect(screen.getAllByRole('article')).toHaveLength(3)
    await user.click(toggle(0))
    expect(card(0).getByRole('button', { name: 'Engelle' })).toBeInTheDocument()
  })

  it('isimdeki HTML düz metin olarak gösterilir (XSS)', async () => {
    const evil = { id: 104, full_name: '<img src=x onerror=alert(1)>', mentor_id: 4 }
    appointmentApi.listAppointments.mockResolvedValue({
      items: [appointment(30, 'pending', evil)],
      limit: 20,
      offset: 0,
      has_more: false,
    })
    const user = await renderPage()
    await user.click(toggle(0, evil.full_name))
    await user.click(card(0).getByRole('button', { name: 'Engelle' }))
    expect(card(0).getByRole('group', { name: 'Engelleme onayı' })).toHaveTextContent(
      `Engellersen ${evil.full_name} ile`,
    )
    expect(document.querySelector('img')).toBeNull()
  })
})
