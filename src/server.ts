/**
 * peepless/server: the counter end of peepless, as one web-standard handler
 * (Request → Response), so it runs unchanged in a Next.js route, a Vercel or
 * Netlify function, a Supabase Edge Function, Deno, Bun or Cloudflare Workers.
 *
 * Each beacon becomes a few counter names and a +1 on today's (UTC) total for
 * each. Nothing else is kept: not the IP address, the User-Agent, the URL, the
 * referrer or a time. The IP only keys this minute's in-memory rate limit, and
 * the User-Agent only decides whether the sender is a bot.
 *
 * Counter names:
 *   pageview, visit, human, <your events>
 *   from:<source>    on a visit: search, social sites by name, direct or other
 *   page:<pattern>   the page-type pattern ("/docs/*"), or page:other
 *   country:<cc>     on a visit, when the host tells us the country ("country:us"), else country:xx
 */

import { countersOf, SOURCES, utcDay, type Source } from './internal/counters'
import { BUILT_IN, EVENT, MAX_BODY, PROJECT, ROUTE } from './internal/wire'

export { SOURCES, sourceOf, type Source } from './internal/counters'

export interface ProjectConfig {
  /** The site's origin(s), e.g. "https://example.com". Beacons from anywhere else are refused. "www." is accepted too. */
  origin: string | readonly string[]
  /** The "used it" events this project may count, e.g. ["signed_up", "exported"]. */
  events?: readonly string[]
  /** The page-type patterns the client sends (the same list as its `routes`). Anything else counts as page:other. */
  routes?: readonly string[]
}

export interface Store {
  /** Add one to each counter's total for this UTC day. */
  add(project: string, counters: readonly string[], day: string): Promise<void>
}

export interface HandlerOptions {
  /** Projects by name, the name each client passes as `project`. */
  projects: Record<string, ProjectConfig>
  store: Store
  /** Beacons per address per project per minute before the rest are dropped. Default 60. */
  perMinute?: number
  /**
   * The visitor's two-letter country code, or null. Default: the first of
   * x-vercel-ip-country, cf-ipcountry and cloudfront-viewer-country. Pass `() => null`
   * to count no countries.
   */
  country?: (req: Request) => string | null | undefined
  /** Where a visit came from, first match wins. Default: SOURCES. */
  sources?: readonly Source[]
}

// Named crawlers mostly end in "bot" (Googlebot, DuckDuckBot), which the first two alternatives
// catch. Browsers that only look similar (DuckDuckGo, YaBrowser) and in-app browsers stay out.
const BOT =
  /bot\b|bot\/|crawl|spider|slurp|archiver|headless|lighthouse|pagespeed|gtmetrix|pingdom|uptime|monitor|preview|prerender|facebookexternalhit|embedly|vercel-screenshot|playwright|puppeteer|phantomjs|selenium|python|curl\/|wget\/|httpclient|go-http|okhttp|axios\/|node-fetch|undici|scrapy|feedfetcher|google-inspectiontool|google-read-aloud|mediapartners|adsbot|bingpreview|baiduspider|petalbot|ahrefs|semrush|mj12|dotbot|bytespider|gptbot|chatgpt|claude|anthropic|perplexity|ccbot|cohere|diffbot|amazonbot/i

/**
 * True when the User-Agent names a bot, crawler, link previewer or automation tool.
 * Only a positive match drops a count: a missing or unusual User-Agent may be a
 * proxy's doing, and treating it as a bot could silently stop every count.
 */
export function isBot(ua: string | null | undefined): boolean {
  return !!ua && BOT.test(ua)
}

/** Addresses remembered in one minute before new ones are dropped, so a flood can't grow memory without end. */
const MAX_ADDRESSES = 50_000

/** The default country reader: a two-letter code from the host's geo header, lowercased, or null. */
export function countryOf(req: Request): string | null {
  for (const h of ['x-vercel-ip-country', 'cf-ipcountry', 'cloudfront-viewer-country']) {
    const v = req.headers.get(h)?.trim().toUpperCase()
    // XX: unknown, T1: Tor (Cloudflare).
    if (v && /^[A-Z]{2}$/.test(v) && v !== 'XX' && v !== 'T1') return v.toLowerCase()
  }
  return null
}

const originsOf = (p: ProjectConfig) => (typeof p.origin === 'string' ? [p.origin] : p.origin).map((o) => new URL(o).origin)
const hostsOf = (origins: readonly string[]) => origins.map((o) => new URL(o).hostname.replace(/^www\./, ''))
/** https://example.com also accepts https://www.example.com, and the other way round. */
function allowed(origin: string, origins: readonly string[]): boolean {
  return origins.some((o) => {
    const a = new URL(o)
    const alt = a.hostname.startsWith('www.') ? a.hostname.slice(4) : `www.${a.hostname}`
    return origin === a.origin || origin === `${a.protocol}//${alt}${a.port ? `:${a.port}` : ''}`
  })
}

/**
 * Checks a projects map and throws on the first mistake, so a typo fails at
 * deploy time instead of silently refusing every beacon.
 */
function checkProjects(projects: Record<string, ProjectConfig>): void {
  for (const [name, p] of Object.entries(projects)) {
    if (!PROJECT.test(name)) throw new Error(`peepless: project "${name}" must be lowercase letters, digits and dashes.`)
    const origins = typeof p.origin === 'string' ? [p.origin] : p.origin
    if (!origins.length) throw new Error(`peepless: project "${name}" needs an origin.`)
    for (const o of origins) {
      let u: URL
      try {
        u = new URL(o)
      } catch {
        throw new Error(`peepless: "${o}" (project "${name}") is not a URL like https://example.com.`)
      }
      if (u.origin !== o.replace(/\/+$/, '')) throw new Error(`peepless: give "${name}" an origin only (${u.origin}), with no path.`)
    }
    for (const r of p.routes ?? []) {
      if (!ROUTE.test(r)) throw new Error(`peepless: route "${r}" (project "${name}") must start with / and use letters, digits and - _ . / * [ ] only.`)
    }
    for (const e of p.events ?? []) {
      if (!EVENT.test(e) || BUILT_IN.includes(e)) throw new Error(`peepless: event "${e}" (project "${name}") must be lowercase letters, digits and underscores, and not pageview, visit or human.`)
    }
  }
}

const respond = (status: number, cors: Record<string, string> = {}, error?: string) =>
  new Response(error ? JSON.stringify({ error }) : null, {
    status,
    headers: { ...cors, ...(error ? { 'Content-Type': 'application/json' } : {}), 'Cache-Control': 'no-store' },
  })

/**
 * The counter endpoint. POST a beacon from peepless's client; anything else is refused.
 * Successful and silently-dropped beacons (bots, over the limit) both answer 204, so a
 * bot learns nothing from the reply.
 */
export function createHandler(opts: HandlerOptions): (req: Request) => Promise<Response> {
  checkProjects(opts.projects)
  const perMinute = opts.perMinute ?? 60
  const country = opts.country ?? countryOf
  const sources = opts.sources ?? SOURCES
  const projects = new Map(
    Object.entries(opts.projects).map(([name, p]) => {
      const origins = originsOf(p)
      return [name, { ...p, origins, hosts: hostsOf(origins) }]
    }),
  )
  let minute = 0
  let seen = new Map<string, number>()
  const overLimit = (key: string) => {
    const m = Math.floor(Date.now() / 60_000)
    if (m !== minute) {
      minute = m
      seen = new Map()
    }
    const n = (seen.get(key) ?? 0) + 1
    if (n === 1 && seen.size >= MAX_ADDRESSES) return true
    seen.set(key, n)
    return n > perMinute
  }

  return async (req) => {
    const origin = req.headers.get('origin') ?? ''
    if (req.method === 'OPTIONS') {
      // sendBeacon never preflights; this is for fetch-based clients.
      return respond(204, { 'Access-Control-Allow-Origin': origin || '*', 'Access-Control-Allow-Methods': 'POST', 'Access-Control-Allow-Headers': 'Content-Type', Vary: 'Origin' })
    }
    if (req.method !== 'POST') return new Response(null, { status: 405, headers: { Allow: 'POST, OPTIONS' } })
    // A beacon is under 300 bytes; refuse a big body before reading it.
    if (Number(req.headers.get('content-length') ?? 0) > MAX_BODY) return respond(413, {}, 'too large')
    const raw = await req.text()
    if (raw.length > MAX_BODY) return respond(413, {}, 'too large')
    let b: Record<string, unknown>
    try {
      b = JSON.parse(raw)
      if (typeof b !== 'object' || b === null || Array.isArray(b)) throw new Error()
    } catch {
      return respond(400, {}, 'send {"project", "event"} as JSON')
    }
    const name = typeof b.project === 'string' ? b.project : ''
    const p = projects.get(name)
    if (!p) return respond(404, {}, 'no such project')
    if (!allowed(origin, p.origins)) return respond(403, {}, 'wrong origin')
    const cors = { 'Access-Control-Allow-Origin': origin, Vary: 'Origin' }

    const counters = countersOf(b, { hosts: p.hosts, events: p.events, routes: p.routes, sources, country: () => country(req) })
    if (!counters) return respond(400, cors, 'no event by that name')

    if (isBot(req.headers.get('user-agent'))) return respond(204, cors)
    const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || req.headers.get('x-real-ip') || req.headers.get('cf-connecting-ip') || ''
    if (overLimit(`${ip}|${name}`)) return respond(204, cors)
    try {
      await opts.store.add(name, counters, utcDay())
    } catch (e) {
      console.error('[peepless]', e instanceof Error ? e.message : e)
      return respond(500, cors, 'could not count')
    }
    return respond(204, cors)
  }
}

/**
 * Counts in Supabase, through the `peepless_add` function in
 * starters/supabase/schema.sql. Use the service-role or a secret key, on the server only.
 */
export function supabaseStore(opts: { url: string; key: string; fetch?: typeof fetch }): Store {
  const f = opts.fetch ?? fetch
  const endpoint = `${opts.url.replace(/\/+$/, '')}/rest/v1/rpc/peepless_add`
  // Legacy service_role keys are JWTs and go in Authorization too; new sb_secret_ keys go in apikey alone.
  const headers: Record<string, string> = { apikey: opts.key, 'Content-Type': 'application/json' }
  if (opts.key.startsWith('eyJ')) headers.Authorization = `Bearer ${opts.key}`
  return {
    async add(project, counters, day) {
      const res = await f(endpoint, { method: 'POST', headers, body: JSON.stringify({ p_project: project, p_counters: counters, p_day: day }) })
      if (!res.ok) throw new Error(`Supabase answered ${res.status}: ${(await res.text()).slice(0, 200)}`)
    },
  }
}

/** Counts in memory, for tests and local development. `totals` is "day|project|counter" → count. */
export function memoryStore(): Store & { totals: Map<string, number> } {
  const totals = new Map<string, number>()
  return {
    totals,
    async add(project, counters, day) {
      for (const c of counters) totals.set(`${day}|${project}|${c}`, (totals.get(`${day}|${project}|${c}`) ?? 0) + 1)
    },
  }
}
