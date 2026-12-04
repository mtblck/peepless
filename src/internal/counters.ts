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
  sources: readonly Source[]
  /** The visitor's country code, read only on a visit. */
  country: () => string | null | undefined
}

/** The counters one beacon adds to, or null when its event isn't one this project counts. */
export function countersOf(b: Record<string, unknown>, c: CounterContext): string[] | null {
  if (b.event === 'pageview') {
    const out = ['pageview']
    if (b.visit === true) out.push('visit', `from:${sourceOf(b.ref, c.hosts, c.sources)}`, `country:${c.country() ?? 'xx'}`)
    if (c.routes?.length && typeof b.route === 'string') out.push(`page:${c.routes.includes(b.route) ? b.route : 'other'}`)
    return out
  }
  if (b.event === 'human') return ['human']
  if (typeof b.event === 'string' && !BUILT_IN.includes(b.event) && c.events?.includes(b.event)) return [b.event]
  return null
}
