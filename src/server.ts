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

export interface Source {
  key: string
  /** "example.com" matches it and its subdomains; "google.*" matches google.com, google.co.uk and so on. */
  hosts: readonly string[]
}

export const SOURCES: readonly Source[] = [
  { key: 'search', hosts: ['google.*', 'bing.com', 'duckduckgo.com', 'search.brave.com', 'ecosia.org', 'kagi.com', 'search.yahoo.com', 'yandex.*', 'baidu.com', 'startpage.com', 'qwant.com'] },
  { key: 'ai', hosts: ['chatgpt.com', 'chat.openai.com', 'claude.ai', 'perplexity.ai', 'gemini.google.com', 'copilot.microsoft.com'] },
  { key: 'reddit', hosts: ['reddit.com', 'redd.it'] },
  { key: 'x', hosts: ['x.com', 't.co', 'twitter.com'] },
  { key: 'linkedin', hosts: ['linkedin.com', 'lnkd.in'] },
  { key: 'github', hosts: ['github.com'] },
  { key: 'hn', hosts: ['news.ycombinator.com'] },
  { key: 'producthunt', hosts: ['producthunt.com'] },
  { key: 'bluesky', hosts: ['bsky.app'] },
  { key: 'facebook', hosts: ['facebook.com', 'fb.com', 'l.facebook.com', 'm.facebook.com'] },
  { key: 'youtube', hosts: ['youtube.com', 'youtu.be'] },
]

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

const HOSTNAME = /^[a-z0-9.-]{1,253}$/
/** Route patterns: what fits a counter name in starters/supabase/schema.sql once "page:" is in front. */
const ROUTE = /^\/[A-Za-z0-9_\-.[\]/*]{0,99}$/
/** Addresses remembered in one minute before new ones are dropped, so a flood can't grow memory without end. */
const MAX_ADDRESSES = 50_000
const PROJECT = /^[a-z0-9][a-z0-9-]{0,63}$/
/** Event names: lowercase, digits and underscores; never one of the built-in counters. */
export const EVENT = /^[a-z][a-z0-9_]{0,39}$/
const BUILT_IN = new Set(['pageview', 'visit', 'human'])

function hostMatches(host: string, pattern: string): boolean {
  if (pattern.endsWith('.*')) {
    const base = pattern.slice(0, -2)
    return new RegExp(`(^|\\.)${base.replace(/\./g, '\\.')}\\.[a-z.]+$`).test(host)
  }
  return host === pattern || host.endsWith(`.${pattern}`)
}

/** The source key for a referring hostname: "direct" when there is none or it is the site itself, "other" when no source matches. */
export function sourceOf(ref: unknown, ownHosts: readonly string[], sources: readonly Source[] = SOURCES): string {
  const host = typeof ref === 'string' ? ref.trim().toLowerCase().replace(/^www\./, '') : ''
  if (!host || !HOSTNAME.test(host) || ownHosts.includes(host)) return 'direct'
  return sources.find((s) => s.hosts.some((h) => hostMatches(host, h)))?.key ?? 'other'
}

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

/** Today's date in UTC, YYYY-MM-DD. */
export const utcDay = (now = new Date()) => now.toISOString().slice(0, 10)

/**
 * Checks a projects map and throws on the first mistake, so a typo fails at
 * deploy time instead of silently refusing every beacon.
 */
export function checkProjects(projects: Record<string, ProjectConfig>): void {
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
      if (!EVENT.test(e) || BUILT_IN.has(e)) throw new Error(`peepless: event "${e}" (project "${name}") must be lowercase letters, digits and underscores, and not pageview, visit or human.`)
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
  const projects = new Map(Object.entries(opts.projects).map(([name, p]) => [name, { ...p, origins: originsOf(p) }]))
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
    if (Number(req.headers.get('content-length') ?? 0) > 1024) return respond(413, {}, 'too large')
    const raw = await req.text()
    if (raw.length > 1024) return respond(413, {}, 'too large')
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

    let counters: string[]
    if (b.event === 'pageview') {
      counters = ['pageview']
      if (b.visit === true) {
        counters.push('visit', `from:${sourceOf(b.ref, hostsOf(p.origins), sources)}`)
        counters.push(`country:${country(req) ?? 'xx'}`)
      }
      if (p.routes?.length && typeof b.route === 'string') counters.push(`page:${p.routes.includes(b.route) ? b.route : 'other'}`)
    } else if (b.event === 'human') counters = ['human']
    else if (typeof b.event === 'string' && p.events?.includes(b.event)) counters = [b.event]
    else return respond(400, cors, 'no event by that name')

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
