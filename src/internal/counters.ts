/**
 * Counter names: built here from a beacon by the handler. docs/counters.md is the contract.
 * Internal: SOURCES, sourceOf and Source are re-exported from peepless/server.
 */
import { BUILT_IN } from './wire'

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

const HOSTNAME = /^[a-z0-9.-]{1,253}$/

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

/** Today's date in UTC, YYYY-MM-DD. Days are UTC, and stay UTC. */
export const utcDay = (now = new Date()): string => now.toISOString().slice(0, 10)

export interface CounterContext {
  /** The project's own hostnames, without www.: a referrer from one of these is direct. */
  hosts: readonly string[]
  events?: readonly string[]
  routes?: readonly string[]
  campaigns?: readonly string[]
  sources: readonly Source[]
  /** The visitor's country code, read only on a visit. */
  country: () => string | null | undefined
}

/** The counters one beacon adds to, or null when its event isn't one this project counts. */
export function countersOf(b: Record<string, unknown>, c: CounterContext): string[] | null {
  if (b.event === 'pageview') {
    const out = ['pageview']
    if (b.visit === true) {
      out.push('visit', `from:${sourceOf(b.ref, c.hosts, c.sources)}`, `country:${c.country() ?? 'xx'}`)
      // Only a listed tag becomes a name; anything else is "other", so no free text is ever stored.
      if (c.campaigns?.length && typeof b.via === 'string') out.push(`via:${c.campaigns.includes(b.via) ? b.via : 'other'}`)
    }
    if (c.routes?.length && typeof b.route === 'string') out.push(`page:${c.routes.includes(b.route) ? b.route : 'other'}`)
    return out
  }
  if (b.event === 'human') return ['human']
  if (typeof b.event === 'string' && !BUILT_IN.includes(b.event) && c.events?.includes(b.event)) return [b.event]
  return null
}

/** One stored total: a counter's count for one UTC day. */
export interface CountRow {
  /** UTC day, YYYY-MM-DD. */
  day: string
  counter: string
  count: number
}

/** One day's headline numbers. */
export interface DayTotals {
  day: string
  pageviews: number
  visits: number
  humans: number
}

/** A report built from counter names, so nobody has to parse `from:` by hand. */
export interface Summary {
  pageviews: number
  visits: number
  /** Engaged visits: a real input, or 10 s on screen. */
  humans: number
  /** `from:*`, by source key ("search", "direct"), largest first. */
  sources: Record<string, number>
  /** `via:*`, by campaign tag, largest first. Empty for a project without `campaigns`. */
  campaigns: Record<string, number>
  /** `country:*`, by lowercase country code ("us", "xx" for unknown), largest first. */
  countries: Record<string, number>
  /** `page:*`, by route pattern ("/blog/*", "other"), largest first. */
  pages: Record<string, number>
  /** The project's own events, largest first. */
  events: Record<string, number>
  /** Every day in the range, oldest first, with zeros for days with nothing. */
  days: DayTotals[]
}

const DAY = /^\d{4}-\d{2}-\d{2}$/
/** True for a real calendar day written YYYY-MM-DD. */
export const isDay = (s: unknown): s is string => {
  if (typeof s !== 'string' || !DAY.test(s)) return false
  const t = Date.parse(`${s}T00:00:00Z`)
  // 2026-13-01 doesn't parse; 2026-02-30 parses to March, so it must read back the same.
  return !Number.isNaN(t) && utcDay(new Date(t)) === s
}
/** The day `n` days after `day` (before, for negative n). */
export const addDays = (day: string, n: number): string => utcDay(new Date(Date.parse(`${day}T00:00:00Z`) + n * 864e5))

const ranked = (m: Map<string, number>) => Object.fromEntries([...m].sort((a, b) => b[1] - a[1] || (a[0] < b[0] ? -1 : 1)))

/**
 * Turns stored rows into a report: totals, sources, campaigns, countries, pages, events and a
 * per-day series. With `range`, `days` covers every day in it; without, the days the rows span.
 */
export function summarize(rows: readonly CountRow[], range?: { since: string; until: string }): Summary {
  const groups = { sources: new Map(), campaigns: new Map(), countries: new Map(), pages: new Map(), events: new Map() } as Record<'sources' | 'campaigns' | 'countries' | 'pages' | 'events', Map<string, number>>
  const prefixes = { 'from:': groups.sources, 'via:': groups.campaigns, 'country:': groups.countries, 'page:': groups.pages } as const
  const byDay = new Map<string, DayTotals>()
  const totals = { pageviews: 0, visits: 0, humans: 0 }
  const add = (m: Map<string, number>, k: string, n: number) => m.set(k, (m.get(k) ?? 0) + n)
  for (const { day, counter, count } of rows) {
    // A switch, not an object lookup: an event may be called "constructor".
    const key = counter === 'pageview' ? 'pageviews' : counter === 'visit' ? 'visits' : counter === 'human' ? 'humans' : null
    if (key) {
      totals[key] += count
      const d = byDay.get(day) ?? { day, pageviews: 0, visits: 0, humans: 0 }
      d[key] += count
      byDay.set(day, d)
      continue
    }
    const prefix = (Object.keys(prefixes) as (keyof typeof prefixes)[]).find((p) => counter.startsWith(p))
    if (prefix) add(prefixes[prefix], counter.slice(prefix.length), count)
    else if (!counter.includes(':')) add(groups.events, counter, count)
    // A prefix this version doesn't know (added in a later one) is left out, not misread as an event.
  }
  const known = [...new Set(rows.map((r) => r.day))].sort()
  const since = range?.since ?? known[0]
  const until = range?.until ?? known[known.length - 1]
  const days: DayTotals[] = []
  if (since && until) for (let d = since; d <= until; d = addDays(d, 1)) days.push(byDay.get(d) ?? { day: d, pageviews: 0, visits: 0, humans: 0 })
  return {
    ...totals,
    sources: ranked(groups.sources),
    campaigns: ranked(groups.campaigns),
    countries: ranked(groups.countries),
    pages: ranked(groups.pages),
    events: ranked(groups.events),
    days,
  }
}
