// MentorProfile ekranı testleri (sorumlu: Miraç).
// Kara kutu: profil yok / var / yüklenemedi durumları, profil oluşturma formu ve ders ekleme.
// API katmanı (mentorApi.js) sahte fonksiyonlarla değiştirilir.

import { act, fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router-dom'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { ApiError } from '../services/api.js'
import { addCourse, createProfile, getCourses, getMyProfile } from '../services/mentorApi.js'
import MentorProfile from './MentorProfile.jsx'

vi.mock('../services/mentorApi.js', async (importOriginal) => ({
  ...(await importOriginal()),
  getMyProfile: vi.fn(),
  createProfile: vi.fn(),
  getCourses: vi.fn(),
  addCourse: vi.fn(),
}))

const COURSES = [
  { id: 1, code: 'BYM105', name: 'Matematik I', description: null },
  { id: 6, code: 'BYM222', name: 'Görüntü İşleme', description: null },
  { id: 7, code: 'BYM452', name: 'Görüntü İşleme', description: null },
]

const PROFILE = {
  id: 1,
  user_id: 1,
  bio: 'Matematik dersi verebilirim.',
  department: 'Yazılım Mühendisliği',
  courses: [{ id: 1, code: 'BYM105', name: 'Matematik I' }],
}

const notFound = () => new ApiError(404, 'Mentor profili bulunamadı', { hadToken: true })

function renderPage() {
  return render(
    <MemoryRouter>
      <MentorProfile />
    </MemoryRouter>,
  )
}

// Profili olmayan kullanıcı: form açılana kadar bekler.
async function openCreateForm() {
  getMyProfile.mockRejectedValueOnce(notFound())
  renderPage()
  await screen.findByRole('heading', { name: 'Mentor profili oluştur' })
}

// Profili olan kullanıcı: ders listesi yüklenene kadar bekler.
async function openProfile(profile = PROFILE) {
  getMyProfile.mockResolvedValueOnce(structuredClone(profile))
  renderPage()
  await screen.findByRole('heading', { name: 'Verdiğin dersler' })
  await act(async () => {})
}

const department = () => screen.getByLabelText('Bölüm')
const bio = () => screen.getByLabelText('Kendini tanıt')
const createButton = () => screen.getByRole('button', { name: /Profili oluştur|Kaydediliyor…/ })
const courseSelect = () => screen.getByLabelText('Ders ekle')
const addButton = () => screen.getByRole('button', { name: /Dersi ekle|Ekleniyor…/ })

async function fillForm(dept, text) {
  const user = userEvent.setup()
  if (dept) await user.type(department(), dept)
  if (text) await user.type(bio(), text)
  return user
}

beforeEach(() => {
  vi.resetAllMocks()
  getCourses.mockResolvedValue(structuredClone(COURSES))
})

describe('MentorProfile: profilin yüklenmesi', () => {
  it('yüklenirken bilgi mesajı gösterir', () => {
    getMyProfile.mockReturnValue(new Promise(() => {}))
    renderPage()
    expect(screen.getByText('Profil yükleniyor…')).toBeInTheDocument()
  })

  it('profil yoksa (404) oluşturma formunu açar', async () => {
    await openCreateForm()
    expect(department()).toBeInTheDocument()
    expect(bio()).toBeInTheDocument()
  })

  it('başka bir hatada api.js mesajını gösterir, form açılmaz', async () => {
    getMyProfile.mockRejectedValueOnce(new ApiError(500, null))
    renderPage()
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Sunucuda bir hata oluştu. Lütfen daha sonra tekrar dene.',
    )
    expect(screen.queryByLabelText('Bölüm')).not.toBeInTheDocument()
  })

  it('profil varsa bölüm, tanıtım ve dersleri "KOD · Ad" biçiminde gösterir', async () => {
    await openProfile()
    expect(screen.getByText('Yazılım Mühendisliği')).toBeInTheDocument()
    expect(screen.getByText('Matematik dersi verebilirim.')).toBeInTheDocument()
    expect(screen.getByRole('listitem')).toHaveTextContent('BYM105 · Matematik I')
  })

  it('ders alanı gelmezse "henüz ders eklemedin" der', async () => {
    await openProfile({ ...PROFILE, courses: undefined })
    expect(screen.getByText('Henüz ders eklemedin. Aşağıdan ilk dersini ekle.')).toBeInTheDocument()
  })

  it('arama sayfasına bağlantı verir', async () => {
    await openProfile()
    expect(screen.getByRole('link', { name: 'Başka mentorları ara' })).toHaveAttribute(
      'href',
      '/mentor/search',
    )
  })
})

describe('MentorProfile: profil oluşturma formu doğrulaması (istek gönderilmez)', () => {
  it('boş form → iki alan için de hata, odak ilk hatalı alanda (Bölüm)', async () => {
    await openCreateForm()
    await userEvent.setup().click(createButton())
    expect(screen.getByText('Bölüm adı en az 2 karakter olmalı.')).toBeInTheDocument()
    expect(screen.getByText('Kısa bir tanıtım yaz.')).toBeInTheDocument()
    expect(department()).toHaveFocus()
    expect(createProfile).not.toHaveBeenCalled()
  })

  it('yalnız tanıtım hatalıysa odak tanıtım alanına gider', async () => {
    await openCreateForm()
    const user = await fillForm('Yazılım', '   ')
    await user.click(createButton())
    expect(screen.queryByText(/Bölüm adı/)).not.toBeInTheDocument()
    expect(bio()).toHaveFocus()
    expect(bio()).toHaveAttribute('aria-invalid', 'true')
  })

  it.each([
    ['1 karakter (alt sınırın bir eksiği)', ' a ', 'Bölüm adı en az 2 karakter olmalı.'],
    [
      '101 karakter (üst sınırın bir fazlası)',
      'b'.repeat(101),
      'Bölüm adı en fazla 100 karakter olabilir.',
    ],
  ])('bölüm %s → hata', async (_, value, message) => {
    await openCreateForm()
    fireEvent.change(department(), { target: { value } })
    fireEvent.change(bio(), { target: { value: 'Tanıtım' } })
    fireEvent.submit(createButton().closest('form'))
    expect(screen.getByText(message)).toBeInTheDocument()
    expect(createProfile).not.toHaveBeenCalled()
  })

  it('tanıtım 501 karakter (üst sınırın bir fazlası) → hata', async () => {
    await openCreateForm()
    fireEvent.change(department(), { target: { value: 'Yazılım' } })
    fireEvent.change(bio(), { target: { value: 'c'.repeat(501) } })
    fireEvent.submit(createButton().closest('form'))
    expect(screen.getByText('Tanıtım en fazla 500 karakter olabilir.')).toBeInTheDocument()
    expect(createProfile).not.toHaveBeenCalled()
  })

  it('alanlar sınırları klavyede de uygular (maxLength)', async () => {
    await openCreateForm()
    expect(department()).toHaveAttribute('maxLength', '100')
    expect(bio()).toHaveAttribute('maxLength', '500')
  })

  it('tanıtım sayacı kırpılmış uzunluğu gösterir', async () => {
    await openCreateForm()
    await fillForm(null, '  abc  ')
    expect(screen.getByText('3/500')).toBeInTheDocument()
  })
})

describe('MentorProfile: profil oluşturma isteği', () => {
  it.each([
    ['sınır değerlerle (bölüm 2, tanıtım 500 karakter)', 'ab', 'd'.repeat(500)],
    ['bölüm 100 karakter, tanıtım 1 karakter', 'e'.repeat(100), 'x'],
  ])('%s kabul edilir', async (_, dept, text) => {
    createProfile.mockResolvedValueOnce({ ...PROFILE, department: dept, bio: text, courses: [] })
    await openCreateForm()
    fireEvent.change(department(), { target: { value: dept } })
    fireEvent.change(bio(), { target: { value: text } })
    fireEvent.submit(createButton().closest('form'))
    expect(await screen.findByRole('heading', { name: 'Verdiğin dersler' })).toBeInTheDocument()
    expect(createProfile).toHaveBeenCalledWith({ bio: text, department: dept })
  })

  it('başarılı → kırpılmış değerler gönderilir, profil ve ders bölümü açılır', async () => {
    createProfile.mockResolvedValueOnce({ ...PROFILE, courses: undefined })
    await openCreateForm()
    const user = await fillForm('  Yazılım Mühendisliği ', ' Matematik dersi verebilirim. ')
    await user.click(createButton())
    expect(await screen.findByRole('heading', { name: 'Verdiğin dersler' })).toBeInTheDocument()
    expect(createProfile).toHaveBeenCalledWith({
      bio: 'Matematik dersi verebilirim.',
      department: 'Yazılım Mühendisliği',
    })
    expect(screen.getByText('Henüz ders eklemedin. Aşağıdan ilk dersini ekle.')).toBeInTheDocument()
  })

  it('istek sürerken düğme "Kaydediliyor…" yazar ve kapalıdır', async () => {
    createProfile.mockReturnValueOnce(new Promise(() => {}))
    await openCreateForm()
    const user = await fillForm('Yazılım', 'Tanıtım')
    await user.click(createButton())
    expect(createButton()).toHaveTextContent('Kaydediliyor…')
    expect(createButton()).toBeDisabled()
  })

  it('409 (profil zaten var) → mevcut profil yüklenir', async () => {
    createProfile.mockRejectedValueOnce(new ApiError(409, 'exists', { hadToken: true }))
    await openCreateForm()
    getMyProfile.mockResolvedValueOnce(structuredClone(PROFILE))
    const user = await fillForm('Yazılım', 'Tanıtım')
    await user.click(createButton())
    expect(await screen.findByText('Matematik dersi verebilirim.')).toBeInTheDocument()
    expect(getMyProfile).toHaveBeenCalledTimes(2)
  })

  it('409 sonrası profil de yüklenemezse açıklayıcı mesaj gösterir', async () => {
    createProfile.mockRejectedValueOnce(new ApiError(409, 'exists', { hadToken: true }))
    await openCreateForm()
    getMyProfile.mockRejectedValueOnce(new ApiError(500, null))
    const user = await fillForm('Yazılım', 'Tanıtım')
    await user.click(createButton())
    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Zaten bir mentor profilin var ama yüklenemedi. Biraz sonra tekrar dene.',
    )
  })

  it('422 → backend alanları Türkçe mesaja çevrilir, odak ilk hatalı alanda', async () => {
    createProfile.mockRejectedValueOnce(
      new ApiError(422, [
        { loc: ['body', 'bio'], msg: 'String should have at most 500 characters' },
        { loc: ['body', 'department'], msg: 'String should have at least 2 characters' },
      ]),
    )
    await openCreateForm()
    const user = await fillForm('Yazılım', 'Tanıtım')
    await user.click(createButton())
    expect(await screen.findByText('Bölüm adı 2–100 karakter olmalı.')).toBeInTheDocument()
    expect(screen.getByText('Tanıtım 1–500 karakter olmalı.')).toBeInTheDocument()
    expect(screen.getByRole('alert')).toHaveTextContent('Bazı alanlar geçersiz. Lütfen kontrol et.')
    expect(screen.queryByText(/String should/)).not.toBeInTheDocument()
    expect(department()).toHaveFocus()
  })

  it('422 bilinmeyen alan için yalnız genel mesaj verir', async () => {
    createProfile.mockRejectedValueOnce(new ApiError(422, [{ loc: ['body', 'extra'], msg: 'x' }]))
    await openCreateForm()
    const user = await fillForm('Yazılım', 'Tanıtım')
    await user.click(createButton())
    expect(await screen.findByRole('alert')).toHaveTextContent('Bazı alanlar geçersiz.')
    expect(department()).toHaveAttribute('aria-invalid', 'false')
    expect(bio()).toHaveAttribute('aria-invalid', 'false')
  })

  it('diğer hatalarda api.js mesajı gösterilir', async () => {
    createProfile.mockRejectedValueOnce(new ApiError(0, null))
    await openCreateForm()
    const user = await fillForm('Yazılım', 'Tanıtım')
    await user.click(createButton())
    expect(await screen.findByRole('alert')).toHaveTextContent('Sunucuya ulaşılamadı.')
    expect(createButton()).toBeEnabled()
  })
})

describe('MentorProfile: ders ekleme', () => {
  it('listede profilde olmayan dersler "KOD · Ad" biçiminde çıkar', async () => {
    await openProfile()
    const options = within(courseSelect())
      .getAllByRole('option')
      .map((option) => option.textContent)
    // Aynı adlı iki ders kodlarıyla ayrılır; profildeki BYM105 listede yok.
    expect(options).toEqual(['Ders seç', 'BYM222 · Görüntü İşleme', 'BYM452 · Görüntü İşleme'])
  })

  it('ders seçmeden eklemek → hata mesajı, istek yok', async () => {
    await openProfile()
    await userEvent.setup().click(addButton())
    expect(screen.getByRole('alert')).toHaveTextContent('Eklemek için bir ders seç.')
    expect(addCourse).not.toHaveBeenCalled()
  })

  it('başarılı ekleme → ders listeye girer, seçimden çıkar, başarı mesajı', async () => {
    addCourse.mockResolvedValueOnce({ id: 10, mentor_id: 1, course_id: 7 })
    await openProfile()
    const user = userEvent.setup()
    await user.selectOptions(courseSelect(), '7')
    await user.click(addButton())
    expect(await screen.findByRole('status')).toHaveTextContent(
      'BYM452 · Görüntü İşleme profiline eklendi.',
    )
    expect(addCourse).toHaveBeenCalledWith(7)
    expect(screen.getAllByRole('listitem').map((item) => item.textContent)).toEqual([
      'BYM105 · Matematik I',
      'BYM452 · Görüntü İşleme',
    ])
    expect(courseSelect()).toHaveValue('')
    expect(within(courseSelect()).queryByText('BYM452 · Görüntü İşleme')).not.toBeInTheDocument()
  })

  it.each([
    [409, 'Bu ders zaten profilinde ekli.'],
    [404, 'Seçilen ders bulunamadı. Listeyi yenileyip tekrar dene.'],
    [422, 'Geçersiz ders seçimi. Listeden bir ders seç.'],
    [500, 'Sunucuda bir hata oluştu. Lütfen daha sonra tekrar dene.'],
  ])('%i → Türkçe hata mesajı', async (status, message) => {
    addCourse.mockRejectedValueOnce(new ApiError(status, null, { hadToken: true }))
    await openProfile()
    const user = userEvent.setup()
    await user.selectOptions(courseSelect(), '6')
    await user.click(addButton())
    expect(await screen.findByRole('alert')).toHaveTextContent(message)
    expect(screen.getAllByRole('listitem')).toHaveLength(1)
    expect(addButton()).toBeEnabled()
  })

  it('tüm dersler ekliyse seçim ve düğme kapanır', async () => {
    await openProfile({
      ...PROFILE,
      courses: COURSES.map(({ id, code, name }) => ({ id, code, name })),
    })
    expect(within(courseSelect()).getByRole('option')).toHaveTextContent('Tüm dersler ekli')
    expect(courseSelect()).toBeDisabled()
    expect(addButton()).toBeDisabled()
  })

  it('ders listesi yüklenemezse hata gösterir, ekleme formu çıkmaz', async () => {
    getCourses.mockReset().mockRejectedValueOnce(new ApiError(500, null))
    await openProfile()
    expect(await screen.findByRole('alert')).toHaveTextContent('Ders listesi yüklenemedi:')
    expect(screen.queryByLabelText('Ders ekle')).not.toBeInTheDocument()
  })

  it('ders listesi liste değilse boş kabul edilir', async () => {
    getCourses.mockReset().mockResolvedValueOnce(null)
    await openProfile()
    expect(courseSelect()).toBeDisabled()
    expect(within(courseSelect()).getByRole('option')).toHaveTextContent('Ders seç')
  })
})

describe('MentorProfile: sayfadan erken çıkış', () => {
  // Not: React 19 kapanmış bileşende setState için uyarı vermez; bu testler `active` bayrağı
  // dalının çalıştığını ve hata fırlatılmadığını gösterir (beyaz kutu, dal kapsamı için).
  it.each([
    ['başarılı yanıt', (resolve) => resolve(structuredClone(PROFILE))],
    ['hata yanıtı', (_, reject) => reject(new ApiError(500, null))],
  ])('%s sayfa kapandıktan sonra gelirse hata vermez', async (_, settle) => {
    let resolve
    let reject
    getMyProfile.mockReturnValueOnce(new Promise((res, rej) => ([resolve, reject] = [res, rej])))
    const errorSpy = vi.spyOn(console, 'error')
    const { unmount } = renderPage()
    unmount()
    await act(async () => settle(resolve, reject))
    expect(errorSpy).not.toHaveBeenCalled()
  })
})
