// MentorAppointments ekranı testleri (sorumlu: Miraç). Sözleşme: §18 (randevular), §20 (uygunluk).
// Kara kutu: profil yoksa yönlendirme, gelen talepler (sekmeler, onay/red/iptal/tamamla, hatalar,
// sayfalama) ve uygun saatler (ekleme, doğrulama, kaldırma). API katmanı sahte fonksiyonlarla değiştirilir.

import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../services/api.js'
import {
  actOnRequest,
  createSlot,
  deactivateSlot,
  listRequests,
  listSlots,
} from '../services/mentorAppointmentApi.js'
import { listAllMessages } from '../services/messageApi.js'
import { formatRange, tomorrowKey } from '../services/turkeyTime.js'
import MentorAppointments from './MentorAppointments.jsx'

vi.mock('../services/mentorAppointmentApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  listSlots: vi.fn(),
  createSlot: vi.fn(),
  deactivateSlot: vi.fn(),
  listRequests: vi.fn(),
  actOnRequest: vi.fn(),
}))

vi.mock('../services/messageApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  listAllMessages: vi.fn(),
}))

const slot = (id, startsAt, hours = 1) => ({
  id,
  mentor_user_id: 1,
  starts_at: startsAt,
  ends_at: new Date(Date.parse(startsAt) + hours * 3600 * 1000).toISOString(),
  is_active: true,
})

const SLOTS = [slot(1, '2099-01-10T15:00:00.000Z'), slot(2, '2099-01-12T07:00:00.000Z')]
const PAST_SLOT = slot(3, '2001-01-01T09:00:00.000Z')

function appointment(id, overrides = {}) {
  return {
    id,
    status: 'pending',
    request_note: `Not ${id}`,
    slot: { id: 10 + id, starts_at: '2099-01-10T15:00:00Z', ends_at: '2099-01-10T16:00:00Z' },
    course: { id: 1, code: 'MAT101', name: 'Matematik I' },
    mentor: { id: 1, full_name: 'Ayşe Yılmaz', mentor_id: 1 },
    mentee: { id: 2, full_name: `Öğrenci ${id}` },
    my_role: 'mentor',
    allowed_actions: ['approve', 'reject'],
    ...overrides,
  }
}

const page = (items, hasMore = false) => ({ items, limit: 20, offset: 0, has_more: hasMore })
const WHEN = formatRange('2099-01-10T15:00:00Z', '2099-01-10T16:00:00Z')
const conflict = (detail) => new ApiError(409, detail, { hadToken: true })

function renderPage(state = null) {
  return render(
    <MemoryRouter initialEntries={[{ pathname: '/mentor/randevular', state }]}>
      <MentorAppointments />
    </MemoryRouter>,
  )
}

async function openPage({
  slots = SLOTS,
  requests = [appointment(1), appointment(2)],
  state = null,
} = {}) {
  listSlots.mockResolvedValueOnce(structuredClone(slots))
  listRequests.mockResolvedValueOnce(page(structuredClone(requests)))
  listAllMessages.mockResolvedValue({ items: [], hasMore: false })
  renderPage(state)
  await screen.findByRole('heading', { name: 'Gelen talepler' })
  await act(async () => {})
}

const requestList = (name = 'Onay bekleyen') => screen.getByRole('list', { name })
const cards = (name) => within(requestList(name)).getAllByRole('listitem')
const tab = (name) => screen.getByRole('button', { name })
const slotList = () => screen.getByRole('list', { name: 'Uygun saatlerim' })

beforeEach(() => {
  vi.resetAllMocks()
})

describe('MentorAppointments: sayfa', () => {
  it('yüklenirken bilgi mesajı', () => {
    listSlots.mockReturnValue(new Promise(() => {}))
    renderPage()
    expect(screen.getByRole('heading', { level: 1, name: 'Mentör takvimi' })).toBeInTheDocument()
    expect(screen.getByText('Takvim yükleniyor…')).toBeInTheDocument()
  })

  it('mentör profili yoksa (404) profil oluşturmaya yönlendirir; talepler istenmez', async () => {
    listSlots.mockRejectedValueOnce(
      new ApiError(404, 'Mentör profili bulunamadı.', { hadToken: true }),
    )
    renderPage()
    expect(
      await screen.findByRole('heading', { name: 'Önce mentör profili oluştur' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('link', { name: 'Mentör profili oluştur' })).toHaveAttribute(
      'href',
      '/mentor/profile',
    )
    expect(listRequests).not.toHaveBeenCalled()
  })

  it('başka hata → mesaj ve "Tekrar dene"', async () => {
    listSlots.mockRejectedValueOnce(new ApiError(0, null))
    renderPage()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Takvim yüklenemedi: Sunucuya ulaşılamadı.')
    listSlots.mockResolvedValueOnce([])
    listRequests.mockResolvedValueOnce(page([]))
    await userEvent.click(within(alert).getByRole('button', { name: 'Tekrar dene' }))
    expect(await screen.findByRole('heading', { name: 'Gelen talepler' })).toBeInTheDocument()
  })

  it('sayfa kapandıktan sonra gelen yanıt yok sayılır', async () => {
    let resolve
    listSlots.mockReturnValueOnce(new Promise((r) => (resolve = r)))
    const { unmount } = renderPage()
    unmount()
    await act(async () => resolve([]))
    expect(listRequests).not.toHaveBeenCalled()
  })
})

describe('Gelen talepler', () => {
  it('varsayılan sekme "Onay bekleyen"; kartta zaman, öğrenci, ders, not ve izinli işlemler', async () => {
    await openPage()
    expect(tab('Onay bekleyen')).toHaveAttribute('aria-pressed', 'true')
    expect(listRequests).toHaveBeenCalledWith(
      { statuses: ['pending'], limit: 20, offset: 0 },
      { signal: expect.any(AbortSignal) },
    )
    const [first] = cards()
    expect(first).toHaveTextContent(WHEN)
    expect(first).toHaveTextContent('Onay bekliyor')
    expect(first).toHaveTextContent('Öğrenci 1 · MAT101 · Matematik I')
    expect(first).toHaveTextContent('Not: Not 1')
    expect(
      within(first)
        .getAllByRole('button')
        .map((b) => b.getAttribute('aria-label')),
    ).toEqual([`Onayla: Öğrenci 1, ${WHEN}`, `Reddet: Öğrenci 1, ${WHEN}`])
  })

  it('notsuz talepte not satırı yok; izin verilen işlem yoksa düğme yok', async () => {
    await openPage({ requests: [appointment(1, { request_note: null, allowed_actions: [] })] })
    expect(cards()[0]).not.toHaveTextContent('Not:')
    expect(within(cards()[0]).queryByRole('button')).not.toBeInTheDocument()
  })

  it('bilinmeyen işlem düğme olarak çizilmez', async () => {
    await openPage({ requests: [appointment(1, { allowed_actions: ['approve', 'yeni_islem'] })] })
    expect(within(cards()[0]).getAllByRole('button')).toHaveLength(1)
  })

  it('"message" izni işlem düğmesi değil, kartta "Mesajlar" bölümü açar (Faz 5)', async () => {
    await openPage({
      requests: [appointment(1, { status: 'approved', allowed_actions: ['cancel', 'message'] })],
    })
    const card = within(cards()[0])
    expect(card.getByRole('button', { name: 'Mesajlar' })).toHaveAttribute('aria-expanded', 'false')
    expect(card.getAllByRole('button')).toHaveLength(2)
  })

  it('"Yeni mesaj" bildiriminden gelindiyse doğru sekme ve o kartın mesajları açık gelir', async () => {
    await openPage({
      requests: [appointment(1, { status: 'approved', allowed_actions: ['cancel', 'message'] })],
      state: { openMessagesFor: 1, requestFilter: 'approved' },
    })
    expect(tab('Onaylanan')).toHaveAttribute('aria-pressed', 'true')
    expect(listRequests).toHaveBeenCalledWith(
      expect.objectContaining({ statuses: ['approved'] }),
      expect.anything(),
    )
    expect(
      within(cards('Onaylanan')[0]).getByRole('button', { name: 'Mesajları gizle' }),
    ).toHaveAttribute('aria-expanded', 'true')
  })

  it('allowed_actions alanı yoksa düğme yok; bilinmeyen durum adıyla gösterilir', async () => {
    await openPage({
      requests: [appointment(1, { status: 'yeni_durum', allowed_actions: undefined })],
    })
    expect(cards()[0]).toHaveTextContent('• yeni_durum')
    expect(within(cards()[0]).queryByRole('button')).not.toBeInTheDocument()
  })

  it('boş sekme metni', async () => {
    await openPage({ requests: [] })
    expect(screen.getByText(/Onay bekleyen talep yok\./)).toBeInTheDocument()
  })

  it('sekmeler doğru durumları ister; aynı sekmeye tıklamak yeniden istemez', async () => {
    await openPage()
    listRequests.mockResolvedValueOnce(page([]))
    await userEvent.click(tab('Onaylanan'))
    expect(tab('Onaylanan')).toHaveAttribute('aria-pressed', 'true')
    expect(listRequests).toHaveBeenLastCalledWith(
      { statuses: ['approved'], limit: 20, offset: 0 },
      expect.anything(),
    )
    expect(await screen.findByText('Onaylanmış, yaklaşan randevun yok.')).toBeInTheDocument()
    listRequests.mockResolvedValueOnce(page([]))
    await userEvent.click(tab('Geçmiş'))
    expect(listRequests).toHaveBeenLastCalledWith(
      { statuses: ['completed', 'rejected', 'cancelled'], limit: 20, offset: 0 },
      expect.anything(),
    )
    expect(await screen.findByText('Geçmiş randevun yok.')).toBeInTheDocument()
    await userEvent.click(tab('Geçmiş'))
    expect(listRequests).toHaveBeenCalledTimes(3)
  })

  it('sekme değişirken önceki isteğin yanıtı yok sayılır', async () => {
    await openPage()
    let resolveOld
    listRequests.mockReturnValueOnce(new Promise((r) => (resolveOld = r)))
    await userEvent.click(tab('Onaylanan'))
    listRequests.mockResolvedValueOnce(page([]))
    await userEvent.click(tab('Geçmiş'))
    await act(async () => resolveOld(page([appointment(9, { status: 'approved' })])))
    expect(screen.getByText('Geçmiş randevun yok.')).toBeInTheDocument()
  })

  it('iptal edilen eski isteğin hatası (AbortError) gösterilmez', async () => {
    await openPage()
    let rejectOld
    listRequests.mockReturnValueOnce(new Promise((_, r) => (rejectOld = r)))
    await userEvent.click(tab('Onaylanan'))
    listRequests.mockResolvedValueOnce(page([]))
    await userEvent.click(tab('Geçmiş'))
    await act(async () => rejectOld(new DOMException('iptal', 'AbortError')))
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText('Geçmiş randevun yok.')).toBeInTheDocument()
  })

  it('onayla: istek atılır, kart sekmeden çıkar, sonuç mesajı, odak başlıkta', async () => {
    await openPage()
    actOnRequest.mockResolvedValueOnce(
      appointment(1, { status: 'approved', allowed_actions: ['cancel'] }),
    )
    await userEvent.click(screen.getByRole('button', { name: `Onayla: Öğrenci 1, ${WHEN}` }))
    expect(actOnRequest).toHaveBeenCalledWith(1, 'approve')
    expect(screen.getByRole('status')).toHaveTextContent(
      `Talep onaylandı: Öğrenci 1 · ${WHEN}. Öğrenciye bildirim gönderildi.`,
    )
    expect(cards()).toHaveLength(1)
    expect(screen.getByRole('heading', { name: 'Gelen talepler' })).toHaveFocus()
  })

  it('reddet önce onay ister; odak "Vazgeç"te; Vazgeç istek atmaz', async () => {
    await openPage()
    await userEvent.click(screen.getByRole('button', { name: `Reddet: Öğrenci 1, ${WHEN}` }))
    const box = screen.getByRole('group', {
      name: `Öğrenci 1, ${WHEN}: Bu talebi reddetmek istiyor musun?`,
    })
    expect(within(box).getByRole('button', { name: 'Vazgeç' })).toHaveFocus()
    await userEvent.click(within(box).getByRole('button', { name: 'Vazgeç' }))
    expect(actOnRequest).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: `Reddet: Öğrenci 1, ${WHEN}` })).toBeInTheDocument()
  })

  it('reddet onaylanınca istek atılır ve kart çıkar', async () => {
    await openPage()
    actOnRequest.mockResolvedValueOnce(appointment(1, { status: 'rejected', allowed_actions: [] }))
    await userEvent.click(screen.getByRole('button', { name: `Reddet: Öğrenci 1, ${WHEN}` }))
    await userEvent.click(screen.getByRole('button', { name: 'Evet, reddet' }))
    expect(actOnRequest).toHaveBeenCalledWith(1, 'reject')
    expect(screen.getByRole('status')).toHaveTextContent('Talep reddedildi: Öğrenci 1')
    expect(cards()).toHaveLength(1)
  })

  it('onaylanan sekmesinde iptal (onaylı) ve tamamla', async () => {
    const approved = [
      appointment(1, { status: 'approved', allowed_actions: ['complete'] }),
      appointment(2, { status: 'approved', allowed_actions: ['cancel'] }),
    ]
    await openPage({ requests: [] })
    listRequests.mockResolvedValueOnce(page(approved))
    await userEvent.click(tab('Onaylanan'))
    await screen.findByRole('list', { name: 'Onaylanan' })
    actOnRequest.mockResolvedValueOnce({ ...approved[0], status: 'completed', allowed_actions: [] })
    await userEvent.click(
      screen.getByRole('button', { name: /^Tamamlandı olarak işaretle: Öğrenci 1/ }),
    )
    expect(actOnRequest).toHaveBeenLastCalledWith(1, 'complete')
    actOnRequest.mockResolvedValueOnce({ ...approved[1], status: 'cancelled', allowed_actions: [] })
    await userEvent.click(screen.getByRole('button', { name: /^Randevuyu iptal et: Öğrenci 2/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Evet, iptal et' }))
    expect(actOnRequest).toHaveBeenLastCalledWith(2, 'cancel')
    expect(screen.getByRole('status')).toHaveTextContent('Randevu iptal edildi: Öğrenci 2')
    expect(screen.getByText('Onaylanmış, yaklaşan randevun yok.')).toBeInTheDocument()
  })

  it('sunucu durumu sekmeye uygun dönerse kart yerinde güncellenir', async () => {
    await openPage()
    actOnRequest.mockResolvedValueOnce(
      appointment(1, { request_note: 'Güncel', allowed_actions: [] }),
    )
    await userEvent.click(screen.getByRole('button', { name: `Onayla: Öğrenci 1, ${WHEN}` }))
    expect(cards()).toHaveLength(2)
    expect(cards()[0]).toHaveTextContent('Not: Güncel')
  })

  it('istek sürerken kartın düğmeleri kilitli, basılan "İşleniyor…"', async () => {
    await openPage()
    actOnRequest.mockReturnValueOnce(new Promise(() => {}))
    await userEvent.click(screen.getByRole('button', { name: `Onayla: Öğrenci 1, ${WHEN}` }))
    const buttons = within(cards()[0]).getAllByRole('button')
    expect(buttons[0]).toHaveTextContent('İşleniyor…')
    expect(buttons.every((button) => button.disabled)).toBe(true)
  })

  it('409 → sunucunun Türkçe mesajı ve liste yenilenir', async () => {
    await openPage()
    actOnRequest.mockRejectedValueOnce(conflict('Başlangıç saati geçmiş randevu onaylanamaz.'))
    listRequests.mockResolvedValueOnce(page([appointment(2)]))
    await userEvent.click(screen.getByRole('button', { name: `Onayla: Öğrenci 1, ${WHEN}` }))
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Başlangıç saati geçmiş randevu onaylanamaz.',
    )
    expect(listRequests).toHaveBeenCalledTimes(2)
    await act(async () => {})
    expect(cards()).toHaveLength(1)
  })

  it('404 (randevu artık yok) → mesaj ve liste yenilenir', async () => {
    await openPage()
    actOnRequest.mockRejectedValueOnce(new ApiError(404, 'Randevu bulunamadı.', { hadToken: true }))
    listRequests.mockResolvedValueOnce(page([]))
    await userEvent.click(screen.getByRole('button', { name: `Onayla: Öğrenci 1, ${WHEN}` }))
    expect(screen.getByRole('alert')).toHaveTextContent('Randevu bulunamadı.')
    expect(listRequests).toHaveBeenCalledTimes(2)
  })

  it('403 (engellenmiş öğrenci) → sunucunun metni, liste yenilenmez, reddetmek hâlâ mümkün', async () => {
    const blocked = 'Bu kullanıcıyla yeni randevu veya mesaj oluşturulamaz.'
    await openPage()
    actOnRequest.mockRejectedValueOnce(new ApiError(403, blocked, { hadToken: true }))
    await userEvent.click(screen.getByRole('button', { name: `Onayla: Öğrenci 1, ${WHEN}` }))
    // api.js'in genel 403 metnine ("Hesabın henüz doğrulanmadı…") düşmemeli.
    expect(screen.getByRole('alert')).toHaveTextContent(blocked)
    expect(screen.getByRole('alert')).not.toHaveTextContent('doğrulanmadı')
    expect(listRequests).toHaveBeenCalledTimes(1)
    expect(cards()).toHaveLength(2)

    actOnRequest.mockResolvedValueOnce(appointment(1, { status: 'rejected', allowed_actions: [] }))
    await userEvent.click(screen.getByRole('button', { name: `Reddet: Öğrenci 1, ${WHEN}` }))
    await userEvent.click(screen.getByRole('button', { name: 'Evet, reddet' }))
    expect(actOnRequest).toHaveBeenLastCalledWith(1, 'reject')
    expect(cards()).toHaveLength(1)
  })

  it('ağ hatası → genel mesaj, liste yenilenmez, düğmeler yeniden kullanılabilir', async () => {
    await openPage()
    actOnRequest.mockRejectedValueOnce(new ApiError(0, null))
    await userEvent.click(screen.getByRole('button', { name: `Onayla: Öğrenci 1, ${WHEN}` }))
    expect(screen.getByRole('alert')).toHaveTextContent('Sunucuya ulaşılamadı.')
    expect(listRequests).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: `Onayla: Öğrenci 1, ${WHEN}` })).toBeEnabled()
  })

  it('talepler yüklenemezse mesaj ve "Tekrar dene"', async () => {
    listSlots.mockResolvedValueOnce([])
    listRequests.mockRejectedValueOnce(new ApiError(500, null, { hadToken: true }))
    renderPage()
    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent('Talepler yüklenemedi: Sunucuda bir hata oluştu.')
    listRequests.mockResolvedValueOnce(page([appointment(1)]))
    await userEvent.click(within(alert).getByRole('button', { name: 'Tekrar dene' }))
    expect(await screen.findByRole('list', { name: 'Onay bekleyen' })).toBeInTheDocument()
  })

  it('daha fazla göster: offset, tekrar gelen kayıt ayıklanır, hata mesajı', async () => {
    listSlots.mockResolvedValueOnce([])
    listRequests.mockResolvedValueOnce(page([appointment(1), appointment(2)], true))
    renderPage()
    const more = await screen.findByRole('button', { name: 'Daha fazla göster' })
    listRequests.mockResolvedValueOnce(page([appointment(2), appointment(3)], true))
    await userEvent.click(more)
    expect(listRequests).toHaveBeenLastCalledWith(
      { statuses: ['pending'], limit: 20, offset: 2 },
      { signal: expect.any(AbortSignal) },
    )
    expect(cards()).toHaveLength(3)
    listRequests.mockReturnValueOnce(new Promise(() => {}))
    await userEvent.click(screen.getByRole('button', { name: 'Daha fazla göster' }))
    expect(screen.getByRole('button', { name: 'Yükleniyor…' })).toBeDisabled()
  })

  it('daha fazla göster hatası → mesaj, liste korunur; son sayfada düğme kalkar', async () => {
    listSlots.mockResolvedValueOnce([])
    listRequests.mockResolvedValueOnce(page([appointment(1)], true))
    renderPage()
    const more = await screen.findByRole('button', { name: 'Daha fazla göster' })
    listRequests.mockRejectedValueOnce(new ApiError(0, null))
    await userEvent.click(more)
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Daha fazla talep yüklenemedi: Sunucuya ulaşılamadı.',
    )
    listRequests.mockResolvedValueOnce(page([appointment(2)]))
    await userEvent.click(screen.getByRole('button', { name: 'Daha fazla göster' }))
    expect(cards()).toHaveLength(2)
    expect(screen.queryByRole('button', { name: 'Daha fazla göster' })).not.toBeInTheDocument()
  })

  it('daha fazla göster sürerken sekme değişirse istek iptal edilir, eski yanıt yeni listeye eklenmez', async () => {
    listSlots.mockResolvedValueOnce([])
    listRequests.mockResolvedValueOnce(page([appointment(1), appointment(2)], true))
    renderPage()
    const more = await screen.findByRole('button', { name: 'Daha fazla göster' })
    let resolveMore
    listRequests.mockReturnValueOnce(new Promise((r) => (resolveMore = r)))
    await userEvent.click(more)
    const { signal } = listRequests.mock.lastCall[1]
    expect(signal.aborted).toBe(false)

    const approved = appointment(5, { status: 'approved', allowed_actions: ['cancel'] })
    listRequests.mockResolvedValueOnce(page([approved], true))
    await userEvent.click(tab('Onaylanan'))
    expect(signal.aborted).toBe(true)
    await screen.findByRole('list', { name: 'Onaylanan' })
    await act(async () => resolveMore(page([appointment(3)])))

    expect(cards('Onaylanan')).toHaveLength(1)
    expect(screen.queryByText('Öğrenci 3')).not.toBeInTheDocument()
    // Yeni sekmenin düğmesi eski isteği beklemez.
    expect(screen.getByRole('button', { name: 'Daha fazla göster' })).toBeEnabled()
  })

  const approvedItem = (id) => appointment(id, { status: 'approved', allowed_actions: ['cancel'] })

  // Onay sürerken "Onaylanan" sekmesine geçilir; sekmenin ilk listesi onaydan önce ya da sonra
  // alınmış olabilir. Yanıt açık sekmeye uyduğu için liste her iki sırada da yeniden yüklenir.
  async function approveWhileSwitching(firstApprovedPage) {
    await openPage()
    let resolveAction
    actOnRequest.mockReturnValueOnce(new Promise((r) => (resolveAction = r)))
    await userEvent.click(screen.getByRole('button', { name: `Onayla: Öğrenci 1, ${WHEN}` }))
    listRequests.mockResolvedValueOnce(page(firstApprovedPage))
    await userEvent.click(tab('Onaylanan'))
    await screen.findByRole('list', { name: 'Onaylanan' })
    listRequests.mockResolvedValueOnce(page([approvedItem(1), approvedItem(5)]))
    await act(async () => resolveAction(approvedItem(1)))
    expect(listRequests).toHaveBeenCalledTimes(3)
    expect(listRequests).toHaveBeenLastCalledWith(
      { statuses: ['approved'], limit: 20, offset: 0 },
      expect.anything(),
    )
    await act(async () => {})
  }

  it('işlem sürerken sekme değişirse ve liste onaydan önce alındıysa liste yeniden yüklenir', async () => {
    await approveWhileSwitching([approvedItem(5)])
    expect(cards('Onaylanan')).toHaveLength(2)
    expect(cards('Onaylanan')[0]).toHaveTextContent('Öğrenci 1')
    expect(screen.getByRole('status')).toHaveTextContent('Talep onaylandı: Öğrenci 1')
  })

  it('işlem sürerken sekme değişirse ve liste onaydan sonra alındıysa kart listeden düşmez', async () => {
    await approveWhileSwitching([approvedItem(1), approvedItem(5)])
    expect(cards('Onaylanan')).toHaveLength(2)
    expect(screen.getByRole('status')).toHaveTextContent('Talep onaylandı: Öğrenci 1')
  })

  it('işlem sürerken yanıta uymayan sekmeye geçilirse liste yeniden yüklenmez', async () => {
    await openPage()
    let resolveAction
    actOnRequest.mockReturnValueOnce(new Promise((r) => (resolveAction = r)))
    await userEvent.click(screen.getByRole('button', { name: `Onayla: Öğrenci 1, ${WHEN}` }))
    listRequests.mockResolvedValueOnce(page([]))
    await userEvent.click(tab('Geçmiş'))
    await screen.findByText('Geçmiş randevun yok.')
    await act(async () => resolveAction(approvedItem(1)))
    expect(listRequests).toHaveBeenCalledTimes(2)
    expect(screen.getByText('Geçmiş randevun yok.')).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Talep onaylandı: Öğrenci 1')
  })

  it('sayfa kapanınca süren "daha fazla göster" isteği iptal edilir', async () => {
    listSlots.mockResolvedValueOnce([])
    listRequests.mockResolvedValueOnce(page([appointment(1)], true))
    const { unmount } = renderPage()
    const more = await screen.findByRole('button', { name: 'Daha fazla göster' })
    listRequests.mockReturnValueOnce(new Promise(() => {}))
    await userEvent.click(more)
    const { signal } = listRequests.mock.lastCall[1]
    unmount()
    expect(signal.aborted).toBe(true)
  })
})

describe('Uygun saatlerim', () => {
  it('yalnız gelecekteki saatler listelenir', async () => {
    await openPage({ slots: [PAST_SLOT, ...SLOTS] })
    const items = within(slotList()).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent(formatRange(SLOTS[0].starts_at, SLOTS[0].ends_at))
  })

  it('saat yoksa yönlendirici metin', async () => {
    await openPage({ slots: [PAST_SLOT] })
    expect(screen.getByText(/Henüz uygun saat eklemedin\./)).toBeInTheDocument()
  })

  it('varsayılan değerlerle ekleme: yarın 18:00–19:00, +03:00; liste sıralı güncellenir', async () => {
    await openPage()
    expect(screen.getByLabelText('Gün')).toHaveValue(tomorrowKey())
    expect(screen.getByLabelText('Başlangıç')).toHaveValue('18:00')
    expect(screen.getByLabelText('Bitiş')).toHaveValue('19:00')
    const created = slot(9, '2099-01-11T10:00:00.000Z')
    createSlot.mockResolvedValueOnce(created)
    await userEvent.click(screen.getByRole('button', { name: 'Saati ekle' }))
    expect(createSlot).toHaveBeenCalledWith({
      starts_at: `${tomorrowKey()}T18:00:00+03:00`,
      ends_at: `${tomorrowKey()}T19:00:00+03:00`,
    })
    const label = formatRange(created.starts_at, created.ends_at)
    expect(screen.getByRole('status')).toHaveTextContent(`${label} eklendi.`)
    const texts = within(slotList())
      .getAllByRole('listitem')
      .map((item) => item.textContent)
    expect(texts[1]).toContain(label)
  })

  it('bitiş başlangıçtan önce → alan hatası, odak alanda, istek yok', async () => {
    await openPage()
    const end = screen.getByLabelText('Bitiş')
    await userEvent.clear(end)
    await userEvent.type(end, '17:00')
    await userEvent.click(screen.getByRole('button', { name: 'Saati ekle' }))
    expect(screen.getByText('Bitiş saati başlangıçtan sonra olmalı.')).toBeInTheDocument()
    expect(end).toHaveAttribute('aria-invalid', 'true')
    expect(end).toHaveFocus()
    expect(createSlot).not.toHaveBeenCalled()
  })

  it('boş gün → ilk hatalı alan (Gün) odaklanır', async () => {
    await openPage()
    await userEvent.clear(screen.getByLabelText('Gün'))
    await userEvent.click(screen.getByRole('button', { name: 'Saati ekle' }))
    expect(screen.getByText('Bir gün seç.')).toBeInTheDocument()
    expect(screen.getByLabelText('Gün')).toHaveFocus()
  })

  it('çakışma (409) → sunucunun mesajı; gönderirken düğme kilitli', async () => {
    await openPage()
    let reject
    createSlot.mockReturnValueOnce(new Promise((_, r) => (reject = r)))
    await userEvent.click(screen.getByRole('button', { name: 'Saati ekle' }))
    expect(screen.getByRole('button', { name: 'Ekleniyor…' })).toBeDisabled()
    await act(async () =>
      reject(conflict('Bu saat aralığı başka bir uygunluk aralığıyla çakışıyor.')),
    )
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Bu saat aralığı başka bir uygunluk aralığıyla çakışıyor.',
    )
  })

  it('kaldır: onay sorulur, Vazgeç istek atmaz; onayda liste güncellenir', async () => {
    await openPage()
    const label = formatRange(SLOTS[0].starts_at, SLOTS[0].ends_at)
    await userEvent.click(screen.getByRole('button', { name: `${label} saatini kaldır` }))
    const box = screen.getByRole('group', { name: `${label} saatini kaldırmayı onayla` })
    await userEvent.click(within(box).getByRole('button', { name: 'Vazgeç' }))
    expect(deactivateSlot).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: `${label} saatini kaldır` }))
    let resolve
    deactivateSlot.mockReturnValueOnce(new Promise((r) => (resolve = r)))
    await userEvent.click(screen.getByRole('button', { name: 'Evet, kaldır' }))
    expect(screen.getByRole('button', { name: 'Kaldırılıyor…' })).toBeDisabled()
    await act(async () => resolve({ ...SLOTS[0], is_active: false }))
    expect(deactivateSlot).toHaveBeenCalledWith(1)
    expect(screen.getByRole('status')).toHaveTextContent(`${label} kaldırıldı.`)
    expect(within(slotList()).getAllByRole('listitem')).toHaveLength(1)
  })

  it('talepli saat kaldırılamaz (409) → sunucunun mesajı, saat listede kalır', async () => {
    await openPage()
    const label = formatRange(SLOTS[0].starts_at, SLOTS[0].ends_at)
    deactivateSlot.mockRejectedValueOnce(
      conflict('Bekleyen veya onaylanmış randevusu bulunan uygunluk aralığı pasifleştirilemez.'),
    )
    await userEvent.click(screen.getByRole('button', { name: `${label} saatini kaldır` }))
    await userEvent.click(screen.getByRole('button', { name: 'Evet, kaldır' }))
    expect(screen.getByRole('alert')).toHaveTextContent('pasifleştirilemez')
    expect(within(slotList()).getAllByRole('listitem')).toHaveLength(2)
  })
})
