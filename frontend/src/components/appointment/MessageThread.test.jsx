// MessageThread testleri (sorumlu: Berat). Servis sahte; açma/kapama, liste, gönderme,
// salt okunur durum, hata ve klavye kısayolu denenir.

import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../../services/api.js'
import * as messageApi from '../../services/messageApi.js'
import MessageThread from './MessageThread.jsx'

vi.mock('../../services/messageApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  listAllMessages: vi.fn(),
  sendMessage: vi.fn(),
}))

const ME = { id: 1, full_name: 'Ayşe Yılmaz' }
const CAN = { id: 103, full_name: 'Can Demir' }

const message = (id, sender, body) => ({
  id,
  appointment_id: 7,
  sender,
  body,
  is_mine: sender.id === ME.id,
  created_at: '2026-12-14T09:00:00Z',
})

const appointment = (overrides = {}) => ({
  id: 7,
  status: 'approved',
  allowed_actions: ['cancel', 'message'],
  responded_at: '2026-12-10T10:00:00Z',
  ...overrides,
})

async function open(props = {}) {
  const user = userEvent.setup()
  render(<MessageThread appointment={appointment(props)} />)
  await user.click(screen.getByRole('button', { name: 'Mesajlar' }))
  return user
}

beforeEach(() => {
  messageApi.listAllMessages.mockReset()
  messageApi.sendMessage.mockReset()
  messageApi.listAllMessages.mockResolvedValue([
    message(1, CAN, 'Merhaba, hangi konular?'),
    message(2, ME, 'Türev ve integral.'),
  ])
})

describe('MessageThread', () => {
  it('kapalı başlar; açılınca mesajları yükler, kendi mesajını "Sen" diye gösterir', async () => {
    render(<MessageThread appointment={appointment()} />)
    const toggle = screen.getByRole('button', { name: 'Mesajlar' })
    expect(toggle).toHaveAttribute('aria-expanded', 'false')
    expect(messageApi.listAllMessages).not.toHaveBeenCalled()

    await userEvent.click(toggle)
    expect(screen.getByRole('button', { name: 'Mesajları gizle' })).toHaveAttribute(
      'aria-expanded',
      'true',
    )
    const list = await screen.findByRole('list', { name: 'Mesajlar' })
    const items = within(list).getAllByRole('listitem')
    expect(items).toHaveLength(2)
    expect(items[0]).toHaveTextContent('Can Demir')
    expect(items[0]).toHaveTextContent('Merhaba, hangi konular?')
    expect(items[1]).toHaveTextContent('Sen')
    expect(messageApi.listAllMessages).toHaveBeenCalledWith(7, expect.any(Object))
  })

  it('mesaj gönderir, listeye ekler, alanı temizler ve duyurur', async () => {
    messageApi.sendMessage.mockResolvedValue(message(3, ME, 'Görüşürüz!'))
    const user = await open()
    await screen.findByRole('list', { name: 'Mesajlar' })

    const input = screen.getByLabelText('Mesajın')
    await user.type(input, '  Görüşürüz!  ')
    await user.click(screen.getByRole('button', { name: 'Gönder' }))

    expect(messageApi.sendMessage).toHaveBeenCalledWith(7, '  Görüşürüz!  ')
    expect(await screen.findByText('Görüşürüz!')).toBeInTheDocument()
    expect(input).toHaveValue('')
    expect(input).toHaveFocus()
    expect(screen.getByRole('status')).toHaveTextContent('Mesajın gönderildi.')
  })

  it('Ctrl + Enter gönderir', async () => {
    messageApi.sendMessage.mockResolvedValue(message(3, ME, 'Kısayol'))
    const user = await open()
    await user.type(screen.getByLabelText('Mesajın'), 'Kısayol')
    await user.keyboard('{Control>}{Enter}{/Control}')
    expect(messageApi.sendMessage).toHaveBeenCalledWith(7, 'Kısayol')
  })

  it('boş mesajı göndermez, alanın altında hata gösterir', async () => {
    const user = await open()
    await user.type(screen.getByLabelText('Mesajın'), '   ')
    await user.click(screen.getByRole('button', { name: 'Gönder' }))
    expect(messageApi.sendMessage).not.toHaveBeenCalled()
    expect(screen.getByRole('alert')).toHaveTextContent('Göndermek için bir mesaj yaz.')
    expect(screen.getByLabelText('Mesajın')).toHaveAttribute('aria-invalid', 'true')
  })

  it('409 gelirse yazılanı korur ve nedenini söyler', async () => {
    messageApi.sendMessage.mockRejectedValue(new ApiError(409, 'Randevu durumu mesaja kapalı.'))
    const user = await open()
    await user.type(screen.getByLabelText('Mesajın'), 'Geç kalan mesaj')
    await user.click(screen.getByRole('button', { name: 'Gönder' }))
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Bu randevuda artık yeni mesaj gönderilemez.',
    )
    expect(screen.getByLabelText('Mesajın')).toHaveValue('Geç kalan mesaj')
  })

  it('izin yoksa form yok, salt okunur açıklama var', async () => {
    await open({ status: 'completed', allowed_actions: [] })
    await screen.findByRole('list', { name: 'Mesajlar' })
    expect(screen.queryByLabelText('Mesajın')).not.toBeInTheDocument()
    expect(screen.getByText(/Randevu kapandığı için yeni mesaj gönderilemez/)).toBeInTheDocument()
  })

  it('mesaj yoksa ilk mesaja davet eder', async () => {
    messageApi.listAllMessages.mockResolvedValue([])
    await open()
    expect(await screen.findByText(/Henüz mesaj yok/)).toBeInTheDocument()
  })

  it('yükleme hatasında "Tekrar dene" ile yeniden ister', async () => {
    messageApi.listAllMessages
      .mockRejectedValueOnce(new ApiError(500, 'Sunucu hatası'))
      .mockResolvedValueOnce([message(1, CAN, 'Tekrar geldi')])
    const user = await open()
    await user.click(await screen.findByRole('button', { name: 'Tekrar dene' }))
    expect(await screen.findByText('Tekrar geldi')).toBeInTheDocument()
    expect(messageApi.listAllMessages).toHaveBeenCalledTimes(2)
  })
})
