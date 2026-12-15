// MentorSearch ekranı testleri (sorumlu: Miraç).
// Kara kutu: kullanıcı ne yazar, ekranda ne görür. API katmanı (searchMentors) sahte fonksiyonla değiştirilir.
// Testler sadeleştirmeden önce yazıldı; sadeleştirmeden sonra değiştirilmeden geçmelidir.

import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../services/api.js'
import { getCourses, searchMentors } from '../services/mentorApi.js'
import MentorSearch from './MentorSearch.jsx'

// Kart bağlantı (Link) içerebildiği için bileşen Router içinde çizilir.
const renderInRouter = (ui) => render(<MemoryRouter>{ui}</MemoryRouter>)

vi.mock('../services/mentorApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  searchMentors: vi.fn(),
  getCourses: vi.fn(),
}))

const ZEYNEP = {
  mentor_id: 2,
  full_name: 'Zeynep Arslan',
  department: 'Yazılım Mühendisliği',
  bio: 'Matematik ve algoritma dersi verebilirim.',
  courses: [
    { id: 1, code: 'BYM105', name: 'Matematik I' },
    { id: 3, code: 'BYM302', name: 'Algoritma Analizi' },
  ],
}

const CAN = {
  mentor_id: 3,
  full_name: 'Can Demir',
  department: 'Bilgisayar Mühendisliği',
  bio: 'Veri yapıları konusunda yardımcı olurum.',
  courses: [{ id: 2, code: 'BYM224', name: 'Veri Yapıları ve Algoritmalar' }],
}

const input = () => screen.getByLabelText('Ders adı')
const searchButton = () => screen.getByRole('button', { name: /^(Ara|Aranıyor…)$/ })

async function search(text) {
  const user = userEvent.setup()
  await user.clear(input())
  if (text) await user.type(input(), text)
  await user.click(searchButton())
}

beforeEach(() => {
  searchMentors.mockReset()
  getCourses.mockReset()
  getCourses.mockResolvedValue([])
})

afterEach(() => {
  vi.useRealTimers()
})

describe('MentorSearch: başlangıç', () => {
  it('arama yapılmadan sonuç, hata veya "bulunamadı" mesajı göstermez', () => {
    renderInRouter(<MentorSearch />)
    expect(screen.getByRole('heading', { name: 'Mentör ara' })).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByText('Sonuç bulunamadı')).not.toBeInTheDocument()
    expect(input()).toHaveAttribute('aria-invalid', 'false')
  })
})

describe('MentorSearch: girdi doğrulama (istek gönderilmez)', () => {
  it.each([
    ['boş', ''],
    ['yalnız boşluk', '   '],
  ])('%s arama → hata mesajı, odak kutuda', async (_, text) => {
    renderInRouter(<MentorSearch />)
    await search(text)
    expect(screen.getByText('Aramak için bir ders adı yaz.')).toBeInTheDocument()
    expect(input()).toHaveAttribute('aria-invalid', 'true')
    expect(input()).toHaveAttribute('aria-describedby', 'course-name-error')
    expect(input()).toHaveFocus()
    expect(searchMentors).not.toHaveBeenCalled()
  })

  it('101 karakter (üst sınırın bir fazlası) → hata mesajı, istek yok', async () => {
    renderInRouter(<MentorSearch />)
    // maxLength klavyeyle fazlasını yazdırmaz; yapıştırma vb. durumlar için değer doğrudan verilir.
    fireEvent.change(input(), { target: { value: 'a'.repeat(101) } })
    fireEvent.submit(input().closest('form'))
    expect(screen.getByText('Ders adı en fazla 100 karakter olabilir.')).toBeInTheDocument()
    expect(input()).toHaveFocus()
    expect(searchMentors).not.toHaveBeenCalled()
  })

  it('kutuda en fazla 100 karakter yazılabilir', () => {
    renderInRouter(<MentorSearch />)
    expect(input()).toHaveAttribute('maxLength', '100')
  })

  it('yazmaya başlayınca hata mesajı kalkar, istek gönderilmez', async () => {
    renderInRouter(<MentorSearch />)
    await search('')
    expect(screen.getByText('Aramak için bir ders adı yaz.')).toBeInTheDocument()
    await userEvent.setup().type(input(), 'mat')
    expect(screen.queryByText('Aramak için bir ders adı yaz.')).not.toBeInTheDocument()
    expect(input()).toHaveAttribute('aria-invalid', 'false')
    expect(input()).not.toHaveAttribute('aria-describedby')
    expect(searchMentors).not.toHaveBeenCalled()
  })

  it('hata mesajı geçerli bir aramadan sonra kalkar', async () => {
    searchMentors.mockResolvedValue([])
    renderInRouter(<MentorSearch />)
    await search('')
    expect(screen.getByText('Aramak için bir ders adı yaz.')).toBeInTheDocument()
    await search('Fizik')
    expect(screen.queryByText('Aramak için bir ders adı yaz.')).not.toBeInTheDocument()
    expect(input()).toHaveAttribute('aria-invalid', 'false')
  })
})

describe('MentorSearch: geçerli arama', () => {
  it.each([
    ['1 karakter (alt sınır)', 'a', 'a'],
    ['100 karakter (üst sınır)', 'b'.repeat(100), 'b'.repeat(100)],
    ['baştaki ve sondaki boşluklar', '  Matematik  ', 'Matematik'],
  ])('%s → kırpılmış metinle istek gönderilir', async (_, text, sent) => {
    searchMentors.mockResolvedValue([])
    renderInRouter(<MentorSearch />)
    await search(text)
    expect(searchMentors).toHaveBeenCalledTimes(1)
    expect(searchMentors).toHaveBeenCalledWith(sent, { signal: expect.any(AbortSignal) })
  })

  it('sonuçları sayı ve "KOD · Ad" biçimindeki derslerle listeler', async () => {
    searchMentors.mockResolvedValue([ZEYNEP, CAN])
    renderInRouter(<MentorSearch />)
    await search('algoritma')
    expect(await screen.findByText('“algoritma” için 2 mentör bulundu.')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Zeynep Arslan' })).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Can Demir' })).toBeInTheDocument()
    expect(screen.getByText('BYM302 · Algoritma Analizi')).toBeInTheDocument()
    expect(screen.getAllByRole('article')).toHaveLength(2)
  })

  it('boş liste → "Sonuç bulunamadı" ve aranan metin', async () => {
    searchMentors.mockResolvedValue([])
    renderInRouter(<MentorSearch />)
    await search('Fizik')
    expect(await screen.findByText('Sonuç bulunamadı')).toBeInTheDocument()
    expect(screen.getByText(/“Fizik” dersini veren başka bir mentör yok/)).toBeInTheDocument()
    expect(screen.queryByRole('article')).not.toBeInTheDocument()
  })

  it('liste olmayan yanıt boş sonuç gibi gösterilir', async () => {
    searchMentors.mockResolvedValue(null)
    renderInRouter(<MentorSearch />)
    await search('Fizik')
    expect(await screen.findByText('Sonuç bulunamadı')).toBeInTheDocument()
  })

  it('yeni arama önceki sonuçların yerini alır', async () => {
    searchMentors.mockResolvedValueOnce([ZEYNEP]).mockResolvedValueOnce([CAN])
    renderInRouter(<MentorSearch />)
    await search('mat')
    expect(await screen.findByText('Zeynep Arslan')).toBeInTheDocument()
    await search('veri')
    expect(await screen.findByText('Can Demir')).toBeInTheDocument()
    expect(screen.queryByText('Zeynep Arslan')).not.toBeInTheDocument()
    expect(screen.getByText('“veri” için 1 mentör bulundu.')).toBeInTheDocument()
  })

  it('istek sürerken düğme "Aranıyor…" yazar ve kapalıdır', async () => {
    let finish
    searchMentors.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    renderInRouter(<MentorSearch />)
    await search('mat')
    expect(searchButton()).toHaveTextContent('Aranıyor…')
    expect(searchButton()).toBeDisabled()
    await act(async () => finish([]))
    expect(searchButton()).toHaveTextContent('Ara')
    expect(searchButton()).toBeEnabled()
  })
})

describe('MentorSearch: hatalar', () => {
  it('422 → kutunun altında Türkçe mesaj, odak kutuda, hata kutusu yok', async () => {
    searchMentors.mockRejectedValue(new ApiError(422, [{ loc: ['query', 'course_name'] }]))
    renderInRouter(<MentorSearch />)
    await search('mat')
    expect(await screen.findByText('Ders adı 1–100 karakter olmalı.')).toBeInTheDocument()
    expect(input()).toHaveFocus()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(searchButton()).toBeEnabled()
    await userEvent.setup().type(input(), 'e')
    expect(screen.queryByText('Ders adı 1–100 karakter olmalı.')).not.toBeInTheDocument()
  })

  it.each([
    [
      'sunucuya ulaşılamadı (status 0)',
      0,
      'Sunucuya ulaşılamadı. Bağlantını kontrol edip tekrar dene.',
    ],
    ['sunucu hatası (500)', 500, 'Sunucuda bir hata oluştu. Lütfen daha sonra tekrar dene.'],
    [
      'doğrulanmamış hesap (403)',
      403,
      'Hesabın henüz doğrulanmadı. Doğrulama tamamlanınca bu işlemi yapabilirsin.',
    ],
  ])('%s → hata kutusunda api.js mesajı', async (_, status, message) => {
    searchMentors.mockRejectedValue(new ApiError(status, null))
    renderInRouter(<MentorSearch />)
    await search('mat')
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
  })

  it('mesajı olmayan hata → "Arama yapılamadı."', async () => {
    searchMentors.mockRejectedValue({})
    renderInRouter(<MentorSearch />)
    await search('mat')
    expect(await screen.findByRole('alert')).toHaveTextContent('Arama yapılamadı.')
  })

  it('hatadan sonra yapılan başarılı arama hata kutusunu kaldırır', async () => {
    searchMentors.mockRejectedValueOnce(new ApiError(500, null)).mockResolvedValueOnce([ZEYNEP])
    renderInRouter(<MentorSearch />)
    await search('mat')
    expect(await screen.findByRole('alert')).toBeInTheDocument()
    await search('mat')
    expect(await screen.findByText('Zeynep Arslan')).toBeInTheDocument()
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
  })
})

describe('MentorSearch: istek iptali', () => {
  it('iptal edilen istek (AbortError) ekranda hata göstermez', async () => {
    searchMentors.mockRejectedValue(new DOMException('İptal', 'AbortError'))
    renderInRouter(<MentorSearch />)
    await search('mat')
    await act(async () => {})
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.queryByText('Sonuç bulunamadı')).not.toBeInTheDocument()
  })

  it('sayfadan çıkılınca süren istek iptal edilir', async () => {
    searchMentors.mockReturnValue(new Promise(() => {}))
    const { unmount } = renderInRouter(<MentorSearch />)
    await search('mat')
    const { signal } = searchMentors.mock.calls[0][1]
    expect(signal.aborted).toBe(false)
    unmount()
    expect(signal.aborted).toBe(true)
  })
})

// Görünüm eklemeleri (Berat): ders kısayolları, yükleniyor iskeleti, aranan dersin vurgusu.
describe('MentorSearch: ders kısayolları', () => {
  // Gerçek katalog koda göre sıralı gelir; ilk dersler kısayol için anlamsızdır (Mert, #50).
  const COURSES = [
    { id: 1, code: 'ATA101', name: 'Atatürk İlkeleri ve İnkılap Tarihi I' },
    { id: 2, code: 'BIL104', name: 'Mühendislik Tarihi' },
    { id: 3, code: 'BYM202', name: 'Veri Yapıları ve Algoritmalar' },
    { id: 4, code: 'MAT101', name: 'Matematik I' },
    { id: 5, code: 'MAT901', name: 'matematik ı' },
    { id: 6, code: 'BYM445', name: 'Görüntü İşleme' },
  ]

  const shortcuts = async () =>
    within(await screen.findByRole('list', { name: 'Derslerden seç:' }))
      .getAllByRole('button')
      .map((b) => b.textContent)

  it('yalnız seçilmiş derslerden katalogda olanları, seçim sırasıyla ve birer kez gösterir', async () => {
    getCourses.mockResolvedValue(COURSES)
    renderInRouter(<MentorSearch />)
    expect(await shortcuts()).toEqual(['Matematik I', 'Veri Yapıları ve Algoritmalar'])
  })

  it('en fazla 8 kısayol gösterir', async () => {
    const names = [
      'Matematik I',
      'Matematik II',
      'Fizik I',
      'Fizik II',
      'Bilgisayar Programlama I',
      'Bilgisayar Programlama II',
      'Nesne Yönelimli Programlama',
      'Veri Yapıları ve Algoritmalar',
      'Lineer Cebir',
      'Ayrık Matematik',
    ]
    getCourses.mockResolvedValue(names.map((name, i) => ({ id: i + 1, code: `C${i}`, name })))
    renderInRouter(<MentorSearch />)
    expect(await shortcuts()).toHaveLength(8)
  })

  it('seçilmiş derslerden hiçbiri katalogda yoksa kısayollar çizilmez', async () => {
    getCourses.mockResolvedValue([{ id: 1, code: 'ATA101', name: 'Atatürk İlkeleri I' }])
    renderInRouter(<MentorSearch />)
    await act(async () => {})
    expect(screen.queryByRole('list', { name: 'Derslerden seç:' })).not.toBeInTheDocument()
  })

  it('kısayola tıklanınca kutuyu doldurur ve o dersi arar', async () => {
    getCourses.mockResolvedValue(COURSES)
    searchMentors.mockResolvedValue([ZEYNEP])
    renderInRouter(<MentorSearch />)
    await userEvent.click(await screen.findByRole('button', { name: 'Matematik I' }))
    expect(input()).toHaveValue('Matematik I')
    expect(searchMentors).toHaveBeenCalledWith('Matematik I', expect.anything())
    expect(await screen.findByText('“Matematik I” için 1 mentör bulundu.')).toBeInTheDocument()
  })

  it('ders listesi alınamazsa kısayollar çizilmez, arama çalışır', async () => {
    getCourses.mockRejectedValue(new ApiError(403, null))
    searchMentors.mockResolvedValue([CAN])
    renderInRouter(<MentorSearch />)
    await act(async () => {})
    expect(screen.queryByRole('list', { name: 'Derslerden seç:' })).not.toBeInTheDocument()
    await search('veri')
    expect(screen.getByRole('heading', { name: 'Can Demir' })).toBeInTheDocument()
  })
})

describe('MentorSearch: yükleniyor ve vurgu', () => {
  it('yanıt beklenirken kart iskeletleri gösterir, sonuç gelince kaldırır', async () => {
    let finish
    searchMentors.mockReturnValue(new Promise((resolve) => (finish = resolve)))
    const { container } = renderInRouter(<MentorSearch />)
    await search('veri')
    expect(container.querySelectorAll('.skeleton-card')).toHaveLength(3)
    await act(async () => finish([CAN]))
    expect(container.querySelector('.skeleton-card')).toBeNull()
  })

  it('aranan dersi kartta öne alır ve işaretler', async () => {
    searchMentors.mockResolvedValue([ZEYNEP])
    renderInRouter(<MentorSearch />)
    await search('algoritma')
    const tags = screen.getAllByRole('listitem').filter((li) => li.classList.contains('course-tag'))
    expect(tags.map((tag) => tag.textContent)).toEqual([
      'BYM302 · Algoritma Analizi',
      'BYM105 · Matematik I',
    ])
    expect(tags[0]).toHaveAttribute('data-match')
    expect(tags[1]).not.toHaveAttribute('data-match')
  })
})
