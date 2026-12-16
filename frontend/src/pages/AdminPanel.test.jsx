// AdminPanel ekranı testleri (sorumlu: Miraç). Sözleşme: docs/api-contract.md §24.
// Kara kutu: istatistikler, yetki engeli (403), durum sekmeleri, şikâyet mesajları (delil),
// gerekçeli karar formu (doğrulama, başarı, 403/404/409), sayfalama. API katmanı sahte.

import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import {
  decideComplaint,
  getAdminStats,
  listComplaintMessages,
  listComplaints,
} from '../services/adminApi.js'
import { useAuth } from '../auth/AuthContext.jsx'
import { ApiError } from '../services/api.js'
import AdminPanel from './AdminPanel.jsx'

vi.mock('../auth/AuthContext.jsx', () => ({ useAuth: vi.fn() }))

vi.mock('../services/adminApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  listComplaints: vi.fn(),
  listComplaintMessages: vi.fn(),
  decideComplaint: vi.fn(),
  getAdminStats: vi.fn(),
}))

const ZEYNEP = { id: 2, full_name: 'Zeynep Arslan' }
const CAN = { id: 3, full_name: 'Can Demir' }
const ADMIN = { id: 9, full_name: 'Selin Aydın' }

function complaint(id, overrides = {}) {
  return {
    id,
    appointment_id: 100 + id,
    reporter: ZEYNEP,
    reported_user: CAN,
    category: 'harassment',
    description: `Şikâyet açıklaması ${id}`,
    status: 'open',
    created_at: '2026-12-14T09:00:00Z',
    decision: null,
    ...overrides,
  }
}

function stats(complaints = { open: 2, resolved: 1, dismissed: 0 }) {
  return {
    users: { total: 6, verified: 5, mentors: 2 },
    appointments: { pending: 1, approved: 2, rejected: 0, cancelled: 1, completed: 3 },
    complaints,
  }
}

const page = (items, { offset = 0, hasMore = false, limit = 20 } = {}) => ({
  items,
  limit,
  offset,
  has_more: hasMore,
})

const apiError = (status, detail) => new ApiError(status, detail, { hadToken: true })

// Sonucu testin istediği anda verilen istek (yarış durumlarını sınamak için).
function deferred() {
  let resolve
  const promise = new Promise((done) => {
    resolve = done
  })
  return { promise, resolve }
}

function renderPage() {
  return render(
    <MemoryRouter>
      <AdminPanel />
    </MemoryRouter>,
  )
}

async function openComplaint(user, code = 'SK-2026-0001') {
  const card = await screen.findByRole('listitem', { name: `Şikâyet ${code}` })
  await user.click(within(card).getByRole('button', { name: 'İncele ve karar ver' }))
  return card
}

const signedIn = (overrides = {}) => ({
  user: { id: 4, full_name: 'Elif Şahin', is_verified: true, ...overrides },
})

beforeEach(() => {
  useAuth.mockReturnValue(signedIn())
  getAdminStats.mockResolvedValue(stats())
  listComplaints.mockResolvedValue(page([complaint(1), complaint(2, { category: 'no_show' })]))
  listComplaintMessages.mockResolvedValue(page([], { limit: 100 }))
})

describe('yükleme ve yetki', () => {
  it('istatistikler ve açık şikâyetler; sekmelerde sayılar', async () => {
    renderPage()
    expect(screen.getByText('Yönetim paneli yükleniyor…')).toBeInTheDocument()

    const users = await screen.findByRole('heading', { name: 'Kullanıcılar' })
    const usersCard = users.closest('.stat-card')
    expect(within(usersCard).getByText('E-postası doğrulanmış').nextSibling).toHaveTextContent('5')
    const appointments = screen.getByRole('heading', { name: 'Randevular' }).closest('.stat-card')
    expect(within(appointments).getByText('Tamamlandı').nextSibling).toHaveTextContent('3')

    expect(screen.getByRole('button', { name: 'Açık (2)' })).toHaveAttribute('aria-pressed', 'true')
    expect(screen.getByRole('button', { name: 'Haklı bulunan (1)' })).toHaveAttribute(
      'aria-pressed',
      'false',
    )

    const card = await screen.findByRole('listitem', { name: 'Şikâyet SK-2026-0001' })
    expect(listComplaints).toHaveBeenCalledWith(
      { status: 'open', limit: 20, offset: 0 },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )
    expect(within(card).getByText('Hakaret / taciz')).toBeInTheDocument()
    expect(within(card).getByText('Zeynep Arslan')).toBeInTheDocument()
    expect(within(card).getByText('Can Demir')).toBeInTheDocument()
    expect(within(card).getByText('#101')).toBeInTheDocument()
    expect(within(card).getByText('Şikâyet açıklaması 1')).toBeInTheDocument()
    expect(
      within(screen.getByRole('listitem', { name: 'Şikâyet SK-2026-0002' })).getByText(
        'Seansa gelmedi',
      ),
    ).toBeInTheDocument()
  })

  it('admin olmayan kullanıcı (403): sunucunun metni ve engel; şikâyet istenmez', async () => {
    getAdminStats.mockRejectedValue(apiError(403, 'Bu işlem için yönetici yetkisi gerekir.'))
    renderPage()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Bu işlem için yönetici yetkisi gerekir.')
    expect(alert).toHaveTextContent('yalnızca yönetici hesaplarına açıktır')
    // api.js'in genel 403 metni (e-posta doğrulaması) gösterilmez.
    expect(alert).not.toHaveTextContent('Hesabın henüz doğrulanmadı')
    expect(screen.getByRole('link', { name: 'Ana sayfaya dön' })).toHaveAttribute('href', '/')
    expect(listComplaints).not.toHaveBeenCalled()
    expect(screen.queryByRole('heading', { name: 'Genel durum' })).not.toBeInTheDocument()
  })

  it('doğrulanmamış e-posta (403): doğrulama istenir, "yalnızca yönetici" denmez', async () => {
    useAuth.mockReturnValue(signedIn({ is_verified: false }))
    getAdminStats.mockRejectedValue(apiError(403, 'E-posta adresi doğrulanmamış.'))
    renderPage()

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('E-posta adresi doğrulanmamış.')
    expect(alert).toHaveTextContent('önce e-posta adresinin doğrulanması gerekir')
    expect(alert).not.toHaveTextContent('yalnızca yönetici hesaplarına açıktır')
    expect(screen.getByRole('link', { name: 'Ana sayfaya dön' })).toHaveAttribute('href', '/')
    expect(listComplaints).not.toHaveBeenCalled()
  })

  it('sunucu hatası: mesaj ve "Tekrar dene"', async () => {
    const user = userEvent.setup()
    getAdminStats.mockRejectedValueOnce(apiError(500, null))
    renderPage()

    expect(await screen.findByRole('alert')).toHaveTextContent('Yönetim paneli yüklenemedi')
    await user.click(screen.getByRole('button', { name: 'Tekrar dene' }))
    expect(await screen.findByRole('heading', { name: 'Genel durum' })).toBeInTheDocument()
    expect(getAdminStats).toHaveBeenCalledTimes(2)
  })
})

describe('sekmeler ve liste', () => {
  it('"Haklı bulunan" sekmesi: verilmiş karar gösterilir, karar formu yok', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('listitem', { name: 'Şikâyet SK-2026-0001' })

    listComplaints.mockResolvedValueOnce(
      page([
        complaint(5, {
          status: 'resolved',
          decision: {
            decided_by: ADMIN,
            reason: 'Mesaj kayıtları incelendi, hakaret doğrulandı.',
            decided_at: '2026-12-15T10:00:00Z',
          },
        }),
      ]),
    )
    await user.click(screen.getByRole('button', { name: 'Haklı bulunan (1)' }))

    const card = await screen.findByRole('listitem', { name: 'Şikâyet SK-2026-0005' })
    expect(listComplaints).toHaveBeenLastCalledWith(
      { status: 'resolved', limit: 20, offset: 0 },
      expect.anything(),
    )
    expect(within(card).getByText('Karar: Haklı bulundu')).toBeInTheDocument()
    expect(within(card).getByText(/Selin Aydın/)).toBeInTheDocument()
    expect(
      within(card).getByText('Mesaj kayıtları incelendi, hakaret doğrulandı.'),
    ).toBeInTheDocument()

    await user.click(within(card).getByRole('button', { name: 'Mesajları gör' }))
    expect(await within(card).findByText('Bu randevuda hiç mesaj yazılmamış.')).toBeInTheDocument()
    expect(within(card).queryByRole('form')).not.toBeInTheDocument()
    expect(within(card).queryByRole('button', { name: 'Kararı kaydet' })).not.toBeInTheDocument()
  })

  // QR-11 (Mert, #73 incelemesi, not 1): kullanıcıdan gelen her metin JSX metni olarak basılır.
  it('şikâyet açıklaması, karar gerekçesi ve adlar düz metin (HTML yorumlanmaz)', async () => {
    const user = userEvent.setup()
    const description = '<img src=x onerror="alert(1)"> açıklama'
    const reason = '<b>kalın</b> gerekçe <img src=x onerror="alert(2)">'
    const name = '<i>Eğik</i> Ad'
    listComplaints.mockResolvedValueOnce(
      page([complaint(1, { description, reporter: { id: 7, full_name: name } })]),
    )
    renderPage()

    const openCard = await screen.findByRole('listitem', { name: 'Şikâyet SK-2026-0001' })
    expect(within(openCard).getByText(description)).toBeInTheDocument()
    expect(within(openCard).getByText(name)).toBeInTheDocument()
    expect(openCard.querySelector('img, i, [onerror]')).toBeNull()

    listComplaints.mockResolvedValueOnce(
      page([
        complaint(5, {
          status: 'resolved',
          description,
          decision: {
            decided_by: { id: 9, full_name: name },
            reason,
            decided_at: '2026-12-15T10:00:00Z',
          },
        }),
      ]),
    )
    await user.click(screen.getByRole('button', { name: 'Haklı bulunan (1)' }))

    const card = await screen.findByRole('listitem', { name: 'Şikâyet SK-2026-0005' })
    expect(within(card).getByText(reason)).toBeInTheDocument()
    expect(
      within(card)
        .getByText(/^Karar: Haklı bulundu/)
        .closest('p'),
    ).toHaveTextContent(name)
    expect(card.querySelector('img, b, i, [onerror]')).toBeNull()
  })

  it('boş sekme metni', async () => {
    const user = userEvent.setup()
    renderPage()
    await screen.findByRole('listitem', { name: 'Şikâyet SK-2026-0001' })
    listComplaints.mockResolvedValueOnce(page([]))
    await user.click(screen.getByRole('button', { name: 'Reddedilen (0)' }))
    expect(await screen.findByText('Reddedilen şikâyet yok.')).toBeInTheDocument()
  })

  it('"Daha fazla göster" sonraki sayfayı ekler, tekrar gelen kaydı çiftlemez', async () => {
    const user = userEvent.setup()
    listComplaints.mockResolvedValueOnce(page([complaint(1), complaint(2)], { hasMore: true }))
    renderPage()
    await screen.findByRole('listitem', { name: 'Şikâyet SK-2026-0002' })

    listComplaints.mockResolvedValueOnce(page([complaint(2), complaint(3)], { offset: 2 }))
    await user.click(screen.getByRole('button', { name: 'Daha fazla göster' }))

    expect(listComplaints).toHaveBeenLastCalledWith(
      { status: 'open', limit: 20, offset: 2 },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )
    expect(
      await screen.findByRole('listitem', { name: 'Şikâyet SK-2026-0003' }),
    ).toBeInTheDocument()
    expect(screen.getAllByRole('listitem', { name: /^Şikâyet SK-/ })).toHaveLength(3)
    expect(screen.queryByRole('button', { name: 'Daha fazla göster' })).not.toBeInTheDocument()
  })

  it('"Daha fazla göster" başarısız olursa hata gösterilir, liste korunur', async () => {
    const user = userEvent.setup()
    listComplaints.mockResolvedValueOnce(page([complaint(1)], { hasMore: true }))
    renderPage()
    await screen.findByRole('listitem', { name: 'Şikâyet SK-2026-0001' })

    listComplaints.mockRejectedValueOnce(apiError(0, null))
    await user.click(screen.getByRole('button', { name: 'Daha fazla göster' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Daha fazla şikâyet yüklenemedi: Sunucuya ulaşılamadı.',
    )
    expect(screen.getByRole('listitem', { name: 'Şikâyet SK-2026-0001' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Daha fazla göster' })).toBeEnabled()
  })

  it('"Daha fazla göster" sürerken sekme değişirse eski yanıt yeni listeye eklenmez', async () => {
    const user = userEvent.setup()
    listComplaints.mockResolvedValueOnce(page([complaint(1), complaint(2)], { hasMore: true }))
    renderPage()
    await screen.findByRole('listitem', { name: 'Şikâyet SK-2026-0002' })

    const more = deferred()
    listComplaints.mockReturnValueOnce(more.promise)
    await user.click(screen.getByRole('button', { name: 'Daha fazla göster' }))
    expect(screen.getByRole('button', { name: 'Yükleniyor…' })).toBeDisabled()

    const decided = {
      decided_by: ADMIN,
      reason: 'Gerekçe metni.',
      decided_at: '2026-12-15T10:00:00Z',
    }
    listComplaints.mockResolvedValueOnce(
      page([complaint(5, { status: 'resolved', decision: decided })]),
    )
    await user.click(screen.getByRole('button', { name: 'Haklı bulunan (1)' }))
    await screen.findByRole('listitem', { name: 'Şikâyet SK-2026-0005' })
    expect(listComplaints.mock.calls[1][1].signal.aborted).toBe(true)

    // Eski sekmenin (Açık) ikinci sayfası geç gelir: yok sayılır.
    await act(async () => more.resolve(page([complaint(3)], { offset: 2 })))
    expect(screen.queryByRole('listitem', { name: 'Şikâyet SK-2026-0003' })).not.toBeInTheDocument()
    expect(screen.getAllByRole('listitem', { name: /^Şikâyet SK-/ })).toHaveLength(1)
    expect(screen.queryByRole('button', { name: /Yükleniyor|Daha fazla göster/ })).toBeNull()
  })

  it('liste yüklenemezse "Tekrar dene" yeniden ister', async () => {
    const user = userEvent.setup()
    listComplaints.mockRejectedValueOnce(apiError(500, null))
    renderPage()
    expect(await screen.findByText(/Şikâyetler yüklenemedi/)).toBeInTheDocument()
    await user.click(screen.getByRole('button', { name: 'Tekrar dene' }))
    expect(
      await screen.findByRole('listitem', { name: 'Şikâyet SK-2026-0001' }),
    ).toBeInTheDocument()
  })
})

describe('mesajlar (delil)', () => {
  it('eskiden yeniye, taraf rozetiyle; gövde düz metin (HTML yorumlanmaz)', async () => {
    const user = userEvent.setup()
    listComplaintMessages.mockResolvedValueOnce(
      page(
        [
          { id: 1, sender: ZEYNEP, body: 'Merhaba', created_at: '2026-12-13T10:00:00Z' },
          {
            id: 2,
            sender: CAN,
            body: '<b>kalın</b> değil',
            created_at: '2026-12-13T10:05:00Z',
          },
        ],
        { limit: 100 },
      ),
    )
    renderPage()
    const card = await openComplaint(user)

    const list = await within(card).findByRole('list', { name: 'Randevu mesajları' })
    expect(listComplaintMessages).toHaveBeenCalledWith(
      1,
      { limit: 100, offset: 0 },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('Zeynep Arslan')
    expect(items[0]).toHaveTextContent('Şikâyet eden')
    expect(items[1]).toHaveTextContent('Şikâyet edilen')
    expect(within(items[1]).getByText('<b>kalın</b> değil')).toBeInTheDocument()
    expect(items[1].querySelector('b')).toBeNull()
    expect(within(card).getByRole('button', { name: 'Ayrıntıları gizle' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
  })

  it('mesajlar yüklenemezse hata ve tekrar deneme; daha fazla mesaj yüklenir', async () => {
    const user = userEvent.setup()
    listComplaintMessages.mockRejectedValueOnce(apiError(404, 'Şikâyet bulunamadı.'))
    renderPage()
    const card = await openComplaint(user)
    expect(await within(card).findByRole('alert')).toHaveTextContent(
      'Mesajlar yüklenemedi: Şikâyet bulunamadı.',
    )

    const first = { id: 1, sender: ZEYNEP, body: 'İlk', created_at: '2026-12-13T10:00:00Z' }
    const second = { id: 2, sender: CAN, body: 'İkinci', created_at: '2026-12-13T10:01:00Z' }
    listComplaintMessages.mockResolvedValueOnce(page([first], { limit: 100, hasMore: true }))
    await user.click(within(card).getByRole('button', { name: 'Tekrar dene' }))
    expect(await within(card).findByText('İlk')).toBeInTheDocument()

    listComplaintMessages.mockRejectedValueOnce(apiError(0, null))
    await user.click(within(card).getByRole('button', { name: 'Daha fazla mesaj yükle' }))
    expect(await within(card).findByRole('alert')).toHaveTextContent(
      'Daha fazla mesaj yüklenemedi: Sunucuya ulaşılamadı.',
    )

    listComplaintMessages.mockResolvedValueOnce(page([second], { limit: 100, offset: 1 }))
    await user.click(within(card).getByRole('button', { name: 'Daha fazla mesaj yükle' }))
    expect(await within(card).findByText('İkinci')).toBeInTheDocument()
    expect(listComplaintMessages).toHaveBeenLastCalledWith(1, { limit: 100, offset: 1 })
  })
})

describe('gerekçeli karar', () => {
  it('karar seçilmeden ve kısa gerekçeyle gönderilmez; odak hatalı alana gider', async () => {
    const user = userEvent.setup()
    renderPage()
    const card = await openComplaint(user)
    const submit = await within(card).findByRole('button', { name: 'Kararı kaydet' })

    await user.click(submit)
    expect(within(card).getByText('Bir karar seç.')).toBeInTheDocument()
    expect(within(card).getByText('Gerekçe en az 10 karakter olmalı.')).toBeInTheDocument()
    expect(within(card).getByRole('radio', { name: /Haklı bul/ })).toHaveFocus()

    await user.click(within(card).getByRole('radio', { name: /Reddet/ }))
    // Düzeltilen alanın hatası hemen kalkar, diğerininki kayda kadar durur.
    expect(within(card).queryByText('Bir karar seç.')).not.toBeInTheDocument()
    expect(within(card).getByText('Gerekçe en az 10 karakter olmalı.')).toBeInTheDocument()
    await user.type(within(card).getByLabelText('Gerekçe'), '   kısa   ')
    await user.click(submit)
    const reason = within(card).getByLabelText('Gerekçe')
    expect(reason).toHaveFocus()
    expect(reason).toHaveAttribute('aria-invalid', 'true')
    expect(reason).toHaveAccessibleDescription(/Gerekçe en az 10 karakter olmalı\./)
    expect(decideComplaint).not.toHaveBeenCalled()
  })

  it('başarılı karar: istek, kart listeden çıkar, bildirim ve sayılar yenilenir', async () => {
    const user = userEvent.setup()
    renderPage()
    const card = await openComplaint(user)

    await user.click(await within(card).findByRole('radio', { name: /Haklı bul/ }))
    await user.type(within(card).getByLabelText('Gerekçe'), 'Mesajlarda hakaret doğrulandı.')
    expect(within(card).getByText(/30 \/ 2000/)).toBeInTheDocument()

    decideComplaint.mockResolvedValueOnce(
      complaint(1, {
        status: 'resolved',
        decision: {
          decided_by: ADMIN,
          reason: 'Mesajlarda hakaret doğrulandı.',
          decided_at: '2026-12-15T12:00:00Z',
        },
      }),
    )
    getAdminStats.mockResolvedValueOnce(stats({ open: 1, resolved: 2, dismissed: 0 }))
    await user.click(within(card).getByRole('button', { name: 'Kararı kaydet' }))

    expect(decideComplaint).toHaveBeenCalledWith(1, {
      status: 'resolved',
      reason: 'Mesajlarda hakaret doğrulandı.',
    })
    expect(await screen.findByRole('status')).toHaveTextContent(
      'SK-2026-0001 için karar kaydedildi: Haklı bulundu.',
    )
    expect(screen.queryByRole('listitem', { name: 'Şikâyet SK-2026-0001' })).not.toBeInTheDocument()
    expect(screen.getByRole('listitem', { name: 'Şikâyet SK-2026-0002' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { level: 2, name: 'Şikâyetler' })).toHaveFocus()
    expect(await screen.findByRole('button', { name: 'Açık (1)' })).toBeInTheDocument()
    expect(getAdminStats).toHaveBeenCalledTimes(2)
  })

  it('başka admin karar vermiş (409): sunucunun metni, kart listeden çıkar', async () => {
    const user = userEvent.setup()
    renderPage()
    const card = await openComplaint(user)
    await user.click(await within(card).findByRole('radio', { name: /Reddet/ }))
    await user.type(within(card).getByLabelText('Gerekçe'), 'Kanıt bulunamadı, reddedildi.')

    decideComplaint.mockRejectedValueOnce(apiError(409, 'Bu şikâyet için zaten karar verilmiş.'))
    await user.click(within(card).getByRole('button', { name: 'Kararı kaydet' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'SK-2026-0001: Bu şikâyet için zaten karar verilmiş.',
    )
    expect(screen.queryByRole('listitem', { name: 'Şikâyet SK-2026-0001' })).not.toBeInTheDocument()
    await waitFor(() => expect(getAdminStats).toHaveBeenCalledTimes(2))
  })

  it('karar sonrası sayılar yenilenemezse eski sayılar kalır, sayfa çalışmaya devam eder', async () => {
    const user = userEvent.setup()
    renderPage()
    const card = await openComplaint(user)
    await user.click(await within(card).findByRole('radio', { name: /Reddet/ }))
    await user.type(within(card).getByLabelText('Gerekçe'), 'Kanıt bulunamadı, reddedildi.')

    decideComplaint.mockResolvedValueOnce(complaint(1, { status: 'dismissed' }))
    getAdminStats.mockRejectedValueOnce(apiError(500, null))
    await user.click(within(card).getByRole('button', { name: 'Kararı kaydet' }))

    expect(await screen.findByRole('status')).toHaveTextContent('karar kaydedildi: Reddedildi.')
    await waitFor(() => expect(getAdminStats).toHaveBeenCalledTimes(2))
    expect(screen.getByRole('button', { name: 'Açık (2)' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Genel durum' })).toBeInTheDocument()
  })

  // Karar isteği sürerken başka sekmeye geçilir (Tuğba, #73). O sekmenin listesi tabList ile gelir;
  // karar isteği testin istediği anda sonuçlanır.
  async function decideWhileSwitching(user, { tab = 'Haklı bulunan (1)', tabList }) {
    renderPage()
    const card = await openComplaint(user)
    await user.click(await within(card).findByRole('radio', { name: /Haklı bul/ }))
    await user.type(within(card).getByLabelText('Gerekçe'), 'Mesajlarda hakaret doğrulandı.')

    const decision = deferred()
    decideComplaint.mockReturnValueOnce(decision.promise)
    await user.click(within(card).getByRole('button', { name: 'Kararı kaydet' }))

    listComplaints.mockReturnValueOnce(tabList)
    await user.click(screen.getByRole('button', { name: tab }))
    return decision
  }

  const resolvedOne = () =>
    complaint(1, {
      status: 'resolved',
      decision: {
        decided_by: ADMIN,
        reason: 'Mesajlarda hakaret doğrulandı.',
        decided_at: '2026-12-15T12:00:00Z',
      },
    })

  const savedNotice = 'SK-2026-0001 için karar kaydedildi: Haklı bulundu.'

  it('karar sürerken sekme değişir, liste şikâyeti zaten içeriyorsa dokunulmaz', async () => {
    const user = userEvent.setup()
    const decision = await decideWhileSwitching(user, {
      tabList: Promise.resolve(page([resolvedOne()])),
    })
    await screen.findByText(/^Karar: Haklı bulundu/)

    await act(async () => decision.resolve(resolvedOne()))
    expect(await screen.findByRole('status')).toHaveTextContent(savedNotice)
    expect(screen.getByRole('listitem', { name: 'Şikâyet SK-2026-0001' })).toBeInTheDocument()
    expect(listComplaints).toHaveBeenCalledTimes(2)
  })

  it('karar kaydedilmeden gelen sekme listesinde şikâyet yoksa ilk sayfa yeniden yüklenir', async () => {
    const user = userEvent.setup()
    const decision = await decideWhileSwitching(user, { tabList: Promise.resolve(page([])) })
    await screen.findByText('Haklı bulunan şikâyet yok.')

    listComplaints.mockResolvedValueOnce(page([resolvedOne()]))
    await act(async () => decision.resolve(resolvedOne()))
    expect(
      await screen.findByRole('listitem', { name: 'Şikâyet SK-2026-0001' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent(savedNotice)
    expect(listComplaints).toHaveBeenCalledTimes(3)
    expect(listComplaints).toHaveBeenLastCalledWith(
      { status: 'resolved', limit: 20, offset: 0 },
      expect.objectContaining({ signal: expect.any(AbortSignal) }),
    )
  })

  it('sekme listesi henüz gelmeden karar kaydedilirse geç gelen eski liste yok sayılır', async () => {
    const user = userEvent.setup()
    const stale = deferred()
    const decision = await decideWhileSwitching(user, { tabList: stale.promise })

    listComplaints.mockResolvedValueOnce(page([resolvedOne()]))
    await act(async () => decision.resolve(resolvedOne()))
    expect(
      await screen.findByRole('listitem', { name: 'Şikâyet SK-2026-0001' }),
    ).toBeInTheDocument()

    await act(async () => stale.resolve(page([])))
    expect(screen.getByRole('listitem', { name: 'Şikâyet SK-2026-0001' })).toBeInTheDocument()
    expect(screen.queryByText('Haklı bulunan şikâyet yok.')).not.toBeInTheDocument()
  })

  it('karar sürerken sonuca uymayan sekmeye geçilirse liste yeniden yüklenmez', async () => {
    const user = userEvent.setup()
    const decision = await decideWhileSwitching(user, {
      tab: 'Reddedilen (0)',
      tabList: Promise.resolve(page([])),
    })
    await screen.findByText('Reddedilen şikâyet yok.')

    await act(async () => decision.resolve(resolvedOne()))
    expect(await screen.findByRole('status')).toHaveTextContent(savedNotice)
    expect(screen.getByText('Reddedilen şikâyet yok.')).toBeInTheDocument()
    expect(listComplaints).toHaveBeenCalledTimes(2)
  })

  it('taraf olunan şikâyet (403): formda sunucunun metni, kart yerinde kalır', async () => {
    const user = userEvent.setup()
    renderPage()
    const card = await openComplaint(user)
    await user.click(await within(card).findByRole('radio', { name: /Haklı bul/ }))
    await user.type(within(card).getByLabelText('Gerekçe'), 'Yeterince uzun bir gerekçe.')

    decideComplaint.mockRejectedValueOnce(
      apiError(403, 'Taraf olduğunuz şikâyete karar veremezsiniz.'),
    )
    await user.click(within(card).getByRole('button', { name: 'Kararı kaydet' }))

    expect(await within(card).findByRole('alert')).toHaveTextContent(
      'Taraf olduğunuz şikâyete karar veremezsiniz.',
    )
    expect(screen.getByRole('listitem', { name: 'Şikâyet SK-2026-0001' })).toBeInTheDocument()
    expect(within(card).getByRole('button', { name: 'Kararı kaydet' })).toBeEnabled()
    expect(getAdminStats).toHaveBeenCalledTimes(1)
  })
})
