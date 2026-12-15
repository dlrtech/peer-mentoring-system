// reviewApi.js testleri (Faz 5, sorumlu: Berat).

import { afterEach, describe, expect, it, vi } from 'vitest'
import { listMentorReviews } from './reviewApi.js'

const API_URL = 'http://api.test' // vite.config.js → test.env.VITE_API_URL

afterEach(() => {
  vi.unstubAllGlobals()
  vi.unstubAllEnvs()
  vi.useRealTimers()
})

describe('gerçek API', () => {
  it('yorumları mentör profili kimliği, limit ve offset ile ister', async () => {
    const fetchMock = vi
      .fn()
      .mockResolvedValue(new Response(JSON.stringify({ items: [], has_more: false })))
    vi.stubGlobal('fetch', fetchMock)
    await listMentorReviews(3, { limit: 5, offset: 10 })
    const [url, options] = fetchMock.mock.calls[0]
    expect(url).toBe(`${API_URL}/mentors/3/reviews?limit=5&offset=10`)
    expect(options.method).toBe('GET')
  })
})

describe('örnek veri modu', () => {
  async function loadMock() {
    vi.stubEnv('VITE_USE_MOCK', 'true')
    vi.resetModules()
    return import('./reviewApi.js')
  }

  async function run(promise) {
    const settled = promise.then(
      (value) => ({ value }),
      (error) => ({ error }),
    )
    await vi.advanceTimersByTimeAsync(400)
    return settled
  }

  it('sayfalı döner; öğrenci adı ya da kimliği içermez', async () => {
    vi.useFakeTimers()
    const mock = await loadMock()
    const first = await run(mock.listMentorReviews(3, { limit: 5, offset: 0 }))
    expect(first.value.items).toHaveLength(5)
    expect(first.value.has_more).toBe(false)
    for (const item of first.value.items) {
      expect(Object.keys(item).sort()).toEqual(['comment', 'created_at'])
      expect(item.created_at).toMatch(/^\d{4}-\d{2}$/)
    }
    const paged = await run(mock.listMentorReviews(3, { limit: 2, offset: 0 }))
    expect(paged.value.has_more).toBe(true)
  })

  it('bilinmeyen mentör için 404 döner', async () => {
    vi.useFakeTimers()
    const mock = await loadMock()
    const { error } = await run(mock.listMentorReviews(999))
    expect(error).toMatchObject({ status: 404 })
  })
})
