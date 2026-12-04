import { describe, expect, it } from 'vitest'
import { createStatsHandler, memoryStore, readCounts, summarize, supabaseStore, type CountRow } from './server'

const rows: CountRow[] = [
  { day: '2026-12-01', counter: 'pageview', count: 10 },
  { day: '2026-12-01', counter: 'visit', count: 4 },
  { day: '2026-12-01', counter: 'human', count: 3 },
  { day: '2026-12-01', counter: 'from:search', count: 3 },
  { day: '2026-12-01', counter: 'from:direct', count: 1 },
  { day: '2026-12-01', counter: 'country:us', count: 4 },
  { day: '2026-12-01', counter: 'page:/blog/*', count: 7 },
  { day: '2026-12-01', counter: 'page:other', count: 3 },
  { day: '2026-12-01', counter: 'exported', count: 2 },
  { day: '2026-12-03', counter: 'pageview', count: 5 },
  { day: '2026-12-03', counter: 'visit', count: 2 },
  { day: '2026-12-03', counter: 'from:direct', count: 2 },
  { day: '2026-12-03', counter: 'via:newsletter', count: 1 },
  { day: '2026-12-03', counter: 'later:thing', count: 9 },
]

describe('summarize', () => {
  it('turns counter names back into a report, largest first, with every day in the range', () => {
    expect(summarize(rows, { since: '2026-11-30', until: '2026-12-03' })).toEqual({
      pageviews: 15,
      visits: 6,
      humans: 3,
      sources: { direct: 3, search: 3 },
      campaigns: { newsletter: 1 },
      countries: { us: 4 },
      pages: { '/blog/*': 7, other: 3 },
      events: { exported: 2 },
      days: [
        { day: '2026-11-30', pageviews: 0, visits: 0, humans: 0 },
        { day: '2026-12-01', pageviews: 10, visits: 4, humans: 3 },
        { day: '2026-12-02', pageviews: 0, visits: 0, humans: 0 },
        { day: '2026-12-03', pageviews: 5, visits: 2, humans: 0 },
      ],
    })
  })

  it('reads an event called constructor as an event', () => {
    expect(summarize([{ day: '2026-12-01', counter: 'constructor', count: 5 }])).toMatchObject({ events: { constructor: 5 }, pageviews: 0, days: [{ day: '2026-12-01', pageviews: 0, visits: 0, humans: 0 }] })
  })

  it('spans the rows without a range, and is empty for none', () => {
    expect(summarize(rows).days.map((d) => d.day)).toEqual(['2026-12-01', '2026-12-02', '2026-12-03'])
    expect(summarize([])).toMatchObject({ pageviews: 0, days: [], sources: {} })
  })
})

describe('reading stores', () => {
  it('memoryStore reads back what was added, for one project and range, a repeated counter once', async () => {
    const store = memoryStore()
    await store.add('a', ['pageview', 'visit', 'visit'], '2026-12-01')
    await store.add('a', ['pageview'], '2026-12-02')
    await store.add('b', ['pageview'], '2026-12-01')
    expect(await readCounts(store, { project: 'a', since: '2026-12-01', until: '2026-12-01' })).toEqual([
      { day: '2026-12-01', counter: 'pageview', count: 1 },
      { day: '2026-12-01', counter: 'visit', count: 1 },
    ])
  })

  it('readCounts refuses a bad query before touching the store', async () => {
    const store = memoryStore()
    await expect(readCounts(store, { project: 'A', since: '2026-12-01', until: '2026-12-02' })).rejects.toThrow(/project/)
    await expect(readCounts(store, { project: 'a', since: '2026-02-30', until: '2026-03-01' })).rejects.toThrow(/YYYY-MM-DD/)
    await expect(readCounts(store, { project: 'a', since: '2026-12-02', until: '2026-12-01' })).rejects.toThrow(/after/)
  })

  it('supabaseStore reads peepless_counts for one project, paging until a page comes back empty', async () => {
    const urls: string[] = []
    const bodies: unknown[] = []
    const fake = (async (url: string, init: RequestInit) => {
      urls.push(url)
      bodies.push(JSON.parse(init.body as string))
      const offset = Number(new URL(url).searchParams.get('offset'))
      // A project whose max rows is 1000: full page, short page, then nothing.
      const n = offset === 0 ? 1000 : offset === 1000 ? 2 : 0
      return Response.json(Array.from({ length: n }, (_, i) => ({ day: '2026-12-01', project: 'my-app', counter: `e${offset + i}`, count: '3' })))
    }) as unknown as typeof fetch
    const got = await supabaseStore({ url: 'https://ref.supabase.co/', key: 'sb_secret_x', fetch: fake }).read('my-app', '2026-12-01', '2026-12-02')
    expect(got).toHaveLength(1002)
    expect(got[0]).toEqual({ day: '2026-12-01', counter: 'e0', count: 3 })
    expect(urls[0]).toBe('https://ref.supabase.co/rest/v1/rpc/peepless_counts?project=eq.my-app&order=day.asc,project.asc,counter.asc&limit=1000&offset=0')
    expect(urls.map((u) => new URL(u).searchParams.get('offset'))).toEqual(['0', '1000', '1002'])
    expect(bodies[0]).toEqual({ p_since: '2026-12-01', p_until: '2026-12-02' })
  })
})

describe('createStatsHandler', () => {
  const TOKEN = 'a-long-random-stats-token'
  const get = (handler: (r: Request) => Promise<Response>, query: string, auth: string | null = `Bearer ${TOKEN}`) =>
    handler(new Request(`https://example.com/api/peepless/stats${query}`, { headers: auth ? { authorization: auth } : {} }))

  it('defaults to the last 30 days, today included', async () => {
    const store = memoryStore()
    const today = new Date().toISOString().slice(0, 10)
    await store.add('my-app', ['pageview'], today)
    const res = await get(createStatsHandler({ store, token: TOKEN }), '?project=my-app')
    const body = await res.json()
    expect(res.status).toBe(200)
    expect(body.until).toBe(today)
    expect(body.days).toHaveLength(30)
    expect(body.pageviews).toBe(1)
  })

  it('stays off without a long enough token, and refuses a wrong one the same way as none', async () => {
    const store = memoryStore()
    expect((await get(createStatsHandler({ store, token: undefined }), '?project=my-app')).status).toBe(503)
    expect((await get(createStatsHandler({ store, token: 'short' }), '?project=my-app', 'Bearer short')).status).toBe(503)
    const handler = createStatsHandler({ store, token: TOKEN })
    const none = await get(handler, '?project=nope!', null)
    const wrong = await get(handler, '?project=my-app', `Bearer ${TOKEN}x`)
    expect([none.status, wrong.status]).toEqual([401, 401])
    expect(await none.text()).toBe(await wrong.text())
    expect((await get(handler, '?project=my-app', `Basic ${TOKEN}`)).status).toBe(401)
  })

  it('refuses a bad range and other methods, and hides a store failure', async () => {
    const handler = createStatsHandler({ store: memoryStore(), token: TOKEN })
    for (const q of ['?project=my-app&until=garbage', '?project=my-app&since=2026-13-01&until=2026-12-01', '?project=my-app&since=2026-02-30&until=2026-03-02'])
      expect((await get(handler, q)).status).toBe(400)
    expect((await get(handler, '?project=my-app&since=2025-01-01&until=2026-12-01')).status).toBe(400)
    expect((await handler(new Request('https://example.com/s', { method: 'POST' }))).status).toBe(405)
    const broken = createStatsHandler({ store: { add: async () => {}, read: () => Promise.reject(new Error('secret detail')) }, token: TOKEN })
    const res = await get(broken, '?project=my-app')
    expect(res.status).toBe(500)
    expect(await res.text()).not.toContain('secret')
  })
})
