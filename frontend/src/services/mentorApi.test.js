// mentorApi.js testleri (sorumlu: Miraç).
// - Gerçek API modu: her fonksiyon doğru uca, doğru gövdeyle gider (api.js sahte).
// - courseLabel: ders adı + kod biçimi.
// - Örnek veri modu: sözleşmedeki kurallar (404, 409, kendi profili aramada yok, Türkçe harfler).

import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

vi.mock('./api.js', async (importOriginal) => {
  const original = await importOriginal()
  return {
    ...original,
    api: { get: vi.fn(), post: vi.fn(), put: vi.fn(), patch: vi.fn(), delete: vi.fn() },
  }
})

// VITE_USE_MOCK modül yüklenirken okunduğu için her mod için modül yeniden yüklenir.
async function loadMentorApi(useMock) {
  vi.resetModules()
  vi.stubEnv('VITE_USE_MOCK', useMock ? 'true' : 'false')
  const mentorApi = await import('./mentorApi.js')
  const { api } = await import('./api.js')
  return { mentorApi, api }
}

afterEach(() => {
  vi.unstubAllEnvs()
})

describe('courseLabel', () => {
  it.each([
    [{ code: 'BYM222', name: 'Görüntü İşleme' }, 'BYM222 · Görüntü İşleme'],
    [{ code: null, name: 'Görüntü İşleme' }, 'Görüntü İşleme'],
    [{ name: 'Matematik I' }, 'Matematik I'],
    [undefined, 'Ders'],
    [null, 'Ders'],
  ])('%j → "%s"', async (course, label) => {
    const { mentorApi } = await loadMentorApi(false)
    expect(mentorApi.courseLabel(course)).toBe(label)
  })
})

describe('gerçek API modu', () => {
  let mentorApi
  let api

  beforeEach(async () => {
    ;({ mentorApi, api } = await loadMentorApi(false))
    for (const method of Object.values(api)) method.mockResolvedValue('yanıt')
  })

  it('örnek veri modu kapalıdır', () => {
    expect(mentorApi.isMockMode).toBe(false)
  })

  it('getMyProfile → GET /mentors/profile', async () => {
    await expect(mentorApi.getMyProfile()).resolves.toBe('yanıt')
    expect(api.get).toHaveBeenCalledWith('/mentors/profile')
  })

  it('createProfile → POST /mentors/profile, yalnız bio ve department', async () => {
    await mentorApi.createProfile({ bio: 'b', department: 'd', fazla: 'x' })
    expect(api.post).toHaveBeenCalledWith('/mentors/profile', { bio: 'b', department: 'd' })
  })

  it('getCourses → GET /courses', async () => {
    await mentorApi.getCourses()
    expect(api.get).toHaveBeenCalledWith('/courses')
  })

  it('addCourse → POST /mentors/courses { course_id }', async () => {
    await mentorApi.addCourse(7)
    expect(api.post).toHaveBeenCalledWith('/mentors/courses', { course_id: 7 })
  })

  it('addCourse harf notuyla → { course_id, letter_grade }', async () => {
    await mentorApi.addCourse(7, 'BA')
    expect(api.post).toHaveBeenCalledWith('/mentors/courses', { course_id: 7, letter_grade: 'BA' })
  })

  it('updateProfile → PATCH /mentors/profile, yalnız verilen alanlar', async () => {
    await mentorApi.updateProfile({ bio: 'Yeni' })
    expect(api.patch).toHaveBeenCalledWith('/mentors/profile', { bio: 'Yeni' })
  })

  it('removeCourse → DELETE /mentors/courses/{id}', async () => {
    await mentorApi.removeCourse(7)
    expect(api.delete).toHaveBeenCalledWith('/mentors/courses/7')
  })

  it('searchMentors ders adını URL için kodlar ve iptal sinyalini iletir', async () => {
    const options = { signal: new AbortController().signal }
    await mentorApi.searchMentors('C++ & Veri Yapıları %', options)
    expect(api.get).toHaveBeenCalledWith(
      '/mentors/search?course_name=C%2B%2B%20%26%20Veri%20Yap%C4%B1lar%C4%B1%20%25',
      options,
    )
  })

  it('searchMentors puan filtresini min_rating olarak ekler, sinyali ayrı iletir', async () => {
    const signal = new AbortController().signal
    await mentorApi.searchMentors('Matematik', { signal, minRating: 3.5 })
    expect(api.get).toHaveBeenCalledWith('/mentors/search?course_name=Matematik&min_rating=3.5', {
      signal,
    })
  })
})

describe('örnek veri modu', () => {
  let mentorApi
  let api

  beforeEach(async () => {
    vi.useFakeTimers()
    ;({ mentorApi, api } = await loadMentorApi(true))
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  // Örnek veri 300 ms gecikmeyle döner; sahte saatle beklemeden çözülür.
  async function call(promise) {
    const settled = promise.then(
      (value) => ({ value }),
      (error) => ({ error }),
    )
    await vi.runAllTimersAsync()
    return settled
  }

  it('örnek veri modu açıktır ve gerçek API çağrılmaz', async () => {
    expect(mentorApi.isMockMode).toBe(true)
    await call(mentorApi.getCourses())
    expect(api.get).not.toHaveBeenCalled()
  })

  it('başlangıçta profil yok → 404', async () => {
    const { error } = await call(mentorApi.getMyProfile())
    expect(error.status).toBe(404)
  })

  it('profilsiz ders eklemek → 404', async () => {
    const { error } = await call(mentorApi.addCourse(1))
    expect(error.status).toBe(404)
  })

  it('profil oluşturulur (kırpılır), ikinci kez → 409', async () => {
    const { value } = await call(mentorApi.createProfile({ bio: ' b ', department: ' d ' }))
    expect(value).toMatchObject({ bio: 'b', department: 'd', courses: [] })
    const { error } = await call(mentorApi.createProfile({ bio: 'b', department: 'd' }))
    expect(error.status).toBe(409)
  })

  it('ders eklenir; aynı ders → 409, olmayan ders → 404', async () => {
    await call(mentorApi.createProfile({ bio: 'b', department: 'd' }))
    const { value } = await call(mentorApi.addCourse(7))
    expect(value).toMatchObject({ course_id: 7 })
    expect((await call(mentorApi.getMyProfile())).value.courses).toEqual([
      { id: 7, code: 'BYM452', name: 'Görüntü İşleme', letter_grade: null },
    ])
    expect((await call(mentorApi.addCourse(7))).error.status).toBe(409)
    expect((await call(mentorApi.addCourse(999))).error.status).toBe(404)
  })

  it('döndürülen profil kopyadır; ekranda değiştirmek örnek veriyi bozmaz', async () => {
    const { value } = await call(mentorApi.createProfile({ bio: 'b', department: 'd' }))
    value.courses.push({ id: 1 })
    expect((await call(mentorApi.getMyProfile())).value.courses).toEqual([])
  })

  it.each([
    ['küçük harf', 'görüntü', ['Can Demir']],
    ['Türkçe büyük İ', 'GÖRÜNTÜ İŞLEME', ['Can Demir']],
    // Aşağıdaki ikisi yalnız Türkçe küçültmeyle eşleşir (toLowerCase "I"yı "i", "İ"yi "i̇" yapar).
    ['Türkçe büyük I → ı', 'YAPILARI', ['Can Demir']],
    ['ders adındaki İ, aramadaki i ile', 'işleme', ['Can Demir']],
    ['iki mentorda ortak ders', 'algoritma', ['Zeynep Arslan', 'Can Demir']],
    ['baştaki ve sondaki boşluk', '  matematik ', ['Zeynep Arslan', 'Elif Kaya']],
    ['eşleşme yok', 'fizik', []],
  ])('arama: %s', async (_, query, names) => {
    const { value } = await call(mentorApi.searchMentors(query))
    expect(value.map((mentor) => mentor.full_name)).toEqual(names)
  })

  it('puan filtresi: yuvarlanmış ortalamaya uygulanır, puansız mentör çıkmaz', async () => {
    const at = async (minRating) =>
      (await call(mentorApi.searchMentors('a', { minRating }))).value.map((m) => m.full_name)
    expect(await at(null)).toEqual(['Zeynep Arslan', 'Can Demir', 'Elif Kaya'])
    expect(await at(4)).toEqual(['Zeynep Arslan', 'Can Demir'])
    expect(await at(4.5)).toEqual(['Zeynep Arslan', 'Can Demir']) // Zeynep 4,5: eşiğe eşit, dahil
    expect(await at(4.7)).toEqual(['Can Demir'])
  })

  it('kendi profili aynı dersi verse de aramada çıkmaz', async () => {
    await call(mentorApi.createProfile({ bio: 'b', department: 'd' }))
    await call(mentorApi.addCourse(4)) // Veritabanı Yönetimi: başka mentorda yok
    const { value } = await call(mentorApi.searchMentors('veritabanı'))
    expect(value).toEqual([])
  })

  it('profil güncelleme: profil yoksa 404, boş istek 422, yalnız gönderilen alan değişir', async () => {
    expect((await call(mentorApi.updateProfile({ bio: 'x' }))).error.status).toBe(404)
    await call(mentorApi.createProfile({ bio: 'b', department: 'd' }))
    expect((await call(mentorApi.updateProfile({}))).error.status).toBe(422)
    const { value } = await call(mentorApi.updateProfile({ department: ' Fizik ' }))
    expect(value).toMatchObject({ bio: 'b', department: 'Fizik' })
    expect((await call(mentorApi.getMyProfile())).value.department).toBe('Fizik')
  })

  it('harf notuyla ders eklenir; geçersiz not 422', async () => {
    await call(mentorApi.createProfile({ bio: 'b', department: 'd' }))
    expect((await call(mentorApi.addCourse(1, 'BA'))).value.letter_grade).toBe('BA')
    expect((await call(mentorApi.getMyProfile())).value.courses[0].letter_grade).toBe('BA')
    expect((await call(mentorApi.addCourse(2, 'FF'))).error.status).toBe(422)
    expect((await call(mentorApi.getMyProfile())).value.courses).toHaveLength(1)
  })

  it('ders çıkarma: profil yoksa 404, profilde olmayan ders 404, başarıda null (204)', async () => {
    expect((await call(mentorApi.removeCourse(1))).error.status).toBe(404)
    await call(mentorApi.createProfile({ bio: 'b', department: 'd' }))
    await call(mentorApi.addCourse(1))
    expect((await call(mentorApi.removeCourse(2))).error.status).toBe(404)
    expect((await call(mentorApi.removeCourse(1))).value).toBeNull()
    expect((await call(mentorApi.getMyProfile())).value.courses).toEqual([])
  })
})
