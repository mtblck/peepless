import { describe, expect, it } from 'vitest'
import { utcDay } from './internal/counters'
import { countryOf, createHandler, isBot, memoryStore, sourceOf, supabaseStore, type ProjectConfig } from './server'

const checkProjects = (projects: Record<string, ProjectConfig>) => createHandler({ projects, store: memoryStore() })

const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'

function setup(extra: Parameters<typeof createHandler>[0] extends infer O ? Partial<O> : never = {}) {
  const store = memoryStore()
  const handler = createHandler({
    projects: { 'my-app': { origin: 'https://example.com', events: ['exported'], routes: ['/', '/docs/*'] } },
    store,
    ...extra,
  })
  const send = (body: unknown, headers: Record<string, string> = {}) =>
    handler(
      new Request('https://example.com/api/peepless', {
        method: 'POST',
        headers: { origin: 'https://example.com', 'user-agent': SAFARI, 'x-forwarded-for': '203.0.113.9', ...headers },
        body: typeof body === 'string' ? body : JSON.stringify(body),
      }),
    )
  const counts = () => Object.fromEntries([...store.totals].map(([k, v]) => [k.split('|')[2], v]))
  return { send, counts, handler }
}

describe('createHandler', () => {
  it('turns an arrival into page view, visit, source, country and page type, and keeps nothing else', async () => {
    const { send, counts } = setup()
    const res = await send({ project: 'my-app', event: 'pageview', visit: true, ref: 'www.google.co.uk', route: '/docs/*' }, { 'x-vercel-ip-country': 'US' })
    expect(res.status).toBe(204)
    expect(counts()).toEqual({ pageview: 1, visit: 1, 'from:search': 1, 'country:us': 1, 'page:/docs/*': 1 })
  })

  it('counts a later page as a page view only, and an unlisted route as page:other', async () => {
    const { send, counts } = setup()
    await send({ project: 'my-app', event: 'pageview', route: '/secret/123' }, { 'x-vercel-ip-country': 'US' })
    expect(counts()).toEqual({ pageview: 1, 'page:other': 1 })
  })

  it('counts an unknown country as xx, and none when told not to', async () => {
    const a = setup()
    await a.send({ project: 'my-app', event: 'pageview', visit: true, ref: '' })
    expect(a.counts()['country:xx']).toBe(1)
    expect(a.counts()['from:direct']).toBe(1)
    const b = setup({ country: () => null })
    await b.send({ project: 'my-app', event: 'pageview', visit: true }, { 'cf-ipcountry': 'DE' })
    expect(b.counts()['country:xx']).toBe(1)
  })

  it('counts human and listed events, and refuses the rest', async () => {
    const { send, counts } = setup()
    expect((await send({ project: 'my-app', event: 'human' })).status).toBe(204)
    expect((await send({ project: 'my-app', event: 'exported' })).status).toBe(204)
    expect((await send({ project: 'my-app', event: 'deleted' })).status).toBe(400)
    expect((await send({ project: 'nope', event: 'human' })).status).toBe(404)
    expect((await send('not json')).status).toBe(400)
    expect((await send('x'.repeat(2000))).status).toBe(413)
    expect((await send('{}', { 'content-length': '5000000' })).status).toBe(413)
    expect(counts()).toEqual({ human: 1, exported: 1 })
  })

  it('takes beacons only from the site, with or without www.', async () => {
    const { send, counts } = setup()
    expect((await send({ project: 'my-app', event: 'human' }, { origin: 'https://evil.test' })).status).toBe(403)
    expect((await send({ project: 'my-app', event: 'human' }, { origin: '' })).status).toBe(403)
    expect((await send({ project: 'my-app', event: 'human' }, { origin: 'https://www.example.com' })).status).toBe(204)
    expect(counts()).toEqual({ human: 1 })
  })

  it('drops bots quietly, but counts a missing User-Agent', async () => {
    const { send, counts } = setup()
    const r = await send({ project: 'my-app', event: 'human' }, { 'user-agent': 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)' })
    expect(r.status).toBe(204)
    expect(counts()).toEqual({})
    await send({ project: 'my-app', event: 'human' }, { 'user-agent': '' })
    expect(counts()).toEqual({ human: 1 })
  })

  it('drops beacons over the per-minute limit for one address', async () => {
    const { send, counts } = setup({ perMinute: 2 })
    for (let i = 0; i < 4; i++) await send({ project: 'my-app', event: 'human' })
    await send({ project: 'my-app', event: 'human' }, { 'x-forwarded-for': '198.51.100.1' })
    expect(counts()).toEqual({ human: 3 })
  })

  it('answers CORS for the site and refuses other methods', async () => {
    const { send, handler } = setup()
    const r = await send({ project: 'my-app', event: 'human' })
    expect(r.headers.get('access-control-allow-origin')).toBe('https://example.com')
    expect((await handler(new Request('https://example.com/api/peepless'))).status).toBe(405)
    expect((await handler(new Request('https://example.com/api/peepless', { method: 'OPTIONS', headers: { origin: 'https://example.com' } }))).status).toBe(204)
  })

  it('answers 500 when the store fails, without the details', async () => {
    const handler = createHandler({ projects: { a: { origin: 'https://a.test' } }, store: { add: () => Promise.reject(new Error('secret detail')) } })
    const r = await handler(new Request('https://a.test/api/peepless', { method: 'POST', headers: { origin: 'https://a.test' }, body: '{"project":"a","event":"human"}' }))
    expect(r.status).toBe(500)
    expect(await r.text()).not.toContain('secret')
  })
})

describe('campaigns, address and isBot', () => {
  it('counts a listed campaign tag and other for the rest, only on a visit of a project with campaigns', async () => {
    const store = memoryStore()
    const handler = createHandler({ projects: { a: { origin: 'https://a.test', campaigns: ['newsletter'] }, b: { origin: 'https://b.test' } }, store, country: () => null })
    const send = (p: string, body: object) => handler(new Request('https://x.test', { method: 'POST', headers: { origin: `https://${p}.test` }, body: JSON.stringify({ project: p, event: 'pageview', ...body }) }))
    await send('a', { visit: true, via: 'newsletter' })
    await send('a', { visit: true, via: 'Robert@example.com' })
    await send('a', { via: 'newsletter' })
    await send('b', { visit: true, via: 'newsletter' })
    const via = [...store.totals.keys()].filter((k) => k.includes('via:')).map((k) => k.split('|').slice(1).join('|'))
    expect(via.sort()).toEqual(['a|via:newsletter', 'a|via:other'])
    expect(() => checkProjects({ a: { origin: 'https://a.test', campaigns: ['other'] } })).toThrow(/not "other"/)
    expect(() => checkProjects({ a: { origin: 'https://a.test', campaigns: ['Spring Sale'] } })).toThrow(/lowercase/)
  })

  it('keys the rate limit on the address option, and drops what isBot says', async () => {
    const store = memoryStore()
    const handler = createHandler({
      projects: { a: { origin: 'https://a.test' } },
      store,
      perMinute: 1,
      address: (req) => req.headers.get('cf-connecting-ip'),
      isBot: (ua) => isBot(ua) || /mymonitor/i.test(ua ?? ''),
    })
    const send = (headers: Record<string, string>) => handler(new Request('https://x.test', { method: 'POST', headers: { origin: 'https://a.test', ...headers }, body: '{"project":"a","event":"human"}' }))
    // A forged x-forwarded-for no longer gets a fresh bucket.
    await send({ 'cf-connecting-ip': '198.51.100.7', 'x-forwarded-for': '1.1.1.1' })
    await send({ 'cf-connecting-ip': '198.51.100.7', 'x-forwarded-for': '2.2.2.2' })
    await send({ 'cf-connecting-ip': '198.51.100.8', 'user-agent': 'MyMonitor/1.0' })
    expect([...store.totals.values()]).toEqual([1])
  })
})

describe('createHandler checks its projects', () => {
  it('throws on a bad name, origin or event', () => {
    expect(() => checkProjects({ 'My App': { origin: 'https://a.test' } })).toThrow(/lowercase/)
    expect(() => checkProjects({ a: { origin: 'a.test' } })).toThrow(/not a URL/)
    expect(() => checkProjects({ a: { origin: 'https://a.test/app' } })).toThrow(/origin only/)
    expect(() => checkProjects({ a: { origin: 'https://a.test', events: ['pageview'] } })).toThrow(/not pageview/)
    expect(() => checkProjects({ a: { origin: 'https://a.test', events: ['Signed-Up'] } })).toThrow(/underscores/)
    expect(() => checkProjects({ a: { origin: 'https://a.test', routes: ['docs/*'] } })).toThrow(/start with \//)
    expect(() => checkProjects({ a: { origin: 'https://a.test', routes: ['/café'] } })).toThrow(/letters/)
    expect(() => checkProjects({ a: { origin: ['https://a.test', 'https://b.test/'], events: ['signed_up'], routes: ['/', '/posts/[id]', '/docs/*'] } })).not.toThrow()
  })
})

describe('helpers', () => {
  it('sorts referrers into sources', () => {
    expect(sourceOf('www.google.com', ['example.com'])).toBe('search')
    expect(sourceOf('old.reddit.com', ['example.com'])).toBe('reddit')
    expect(sourceOf('chatgpt.com', ['example.com'])).toBe('ai')
    expect(sourceOf('example.com', ['example.com'])).toBe('direct')
    expect(sourceOf('', ['example.com'])).toBe('direct')
    expect(sourceOf('someblog.net', ['example.com'])).toBe('other')
    expect(sourceOf('<script>', ['example.com'])).toBe('direct')
  })

  it('reads the country from the host headers, skipping unknown and Tor', () => {
    const r = (h: Record<string, string>) => countryOf(new Request('https://a.test', { headers: h }))
    expect(r({ 'x-vercel-ip-country': 'CN' })).toBe('cn')
    expect(r({ 'cf-ipcountry': 'de' })).toBe('de')
    expect(r({ 'cf-ipcountry': 'XX' })).toBeNull()
    expect(r({ 'cf-ipcountry': 'T1' })).toBeNull()
    expect(r({ 'x-vercel-ip-country': 'United States' })).toBeNull()
    expect(r({})).toBeNull()
  })

  it('knows bots from people', () => {
    for (const ua of ['Googlebot/2.1', 'Mozilla/5.0 (compatible; bingbot/2.0)', 'HeadlessChrome/120', 'curl/8.0', 'GPTBot/1.0', 'facebookexternalhit/1.1']) expect(isBot(ua)).toBe(true)
    for (const ua of [SAFARI, 'Mozilla/5.0 (Linux; Android 14) DuckDuckGo/5', 'Mozilla/5.0 YaBrowser/24', '', null]) expect(isBot(ua)).toBe(false)
  })

  it('dates counts by UTC day', () => {
    expect(utcDay(new Date('2026-12-04T01:30:00-05:00'))).toBe('2026-12-04')
  })
})

describe('supabaseStore', () => {
  it('calls peepless_add, with a legacy JWT key in both headers and a secret key in apikey only', async () => {
    const calls: { url: string; init: RequestInit }[] = []
    const fake = (async (url: string, init: RequestInit) => (calls.push({ url, init }), new Response(null, { status: 204 }))) as unknown as typeof fetch
    await supabaseStore({ url: 'https://ref.supabase.co/', key: 'eyJhbGc.x.y', fetch: fake }).add('my-app', ['pageview', 'visit'], '2026-12-04')
    await supabaseStore({ url: 'https://ref.supabase.co', key: 'sb_secret_abc', fetch: fake }).add('my-app', ['human'], '2026-12-04')
    expect(calls[0].url).toBe('https://ref.supabase.co/rest/v1/rpc/peepless_add')
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ p_project: 'my-app', p_counters: ['pageview', 'visit'], p_day: '2026-12-04' })
    expect((calls[0].init.headers as Record<string, string>).Authorization).toBe('Bearer eyJhbGc.x.y')
    expect((calls[1].init.headers as Record<string, string>).Authorization).toBeUndefined()
    expect((calls[1].init.headers as Record<string, string>).apikey).toBe('sb_secret_abc')
  })

  it('throws when Supabase refuses', async () => {
    const fake = (async () => new Response('permission denied', { status: 401 })) as unknown as typeof fetch
    await expect(supabaseStore({ url: 'https://ref.supabase.co', key: 'k', fetch: fake }).add('a', ['human'], '2026-12-04')).rejects.toThrow(/401/)
  })
})
