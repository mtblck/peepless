/**
 * The reasons the client sends nothing, and the device's opt-out. Internal: the public
 * names (optOut, optIn, isOptedOut, Reason) are re-exported from the package entry.
 */

const IGNORE_KEY = 'peepless:ignore'

/** Storage that never throws (private windows, blocked site data): counts are best effort. */
export function storage(kind: 'localStorage' | 'sessionStorage'): Storage | null {
  try {
    return window[kind]
  } catch {
    return null
  }
}
export function get(s: Storage | null, k: string): string | null {
  try {
    return s?.getItem(k) ?? null
  } catch {
    return null
  }
}
export function set(s: Storage | null, k: string, v: string | null): void {
  try {
    if (v === null) s?.removeItem(k)
    else s?.setItem(k, v)
  } catch {
    /* best effort */
  }
}

/**
 * Why nothing is being sent:
 * - `no-browser`: not running in a browser (server rendering, a worker)
 * - `automated`: `navigator.webdriver` is set (Playwright, Puppeteer, Selenium)
 * - `not-live`: the page isn't on one of the `host`s (localhost, a preview deployment)
 * - `no-beacon`: the browser has no `navigator.sendBeacon`
 * - `opted-out`: this device opted out, with `optOut()` or `?peepless-ignore`
 * - `gpc`: `respectGPC: true` and the browser sends Global Privacy Control
 * - `debug`: `debug: true`, so each beacon is logged to the console instead
 */
export type Reason = 'no-browser' | 'automated' | 'not-live' | 'no-beacon' | 'opted-out' | 'gpc' | 'debug'

/** True when this device asked not to be counted. Kept in this site's local storage, never sent. */
export const isOptedOut = (): boolean => get(storage('localStorage'), IGNORE_KEY) === '1'
/** Stop counting this device, from now on and on later visits. For a privacy page's toggle. */
export const optOut = (): void => set(storage('localStorage'), IGNORE_KEY, '1')
/** Count this device again after `optOut()` or `?peepless-ignore`. */
export const optIn = (): void => set(storage('localStorage'), IGNORE_KEY, null)

/** Reads `?<param>` (opt out) and `?<param>=off` (opt in), then takes it out of the address bar. */
export function readIgnoreParam(param: string): void {
  const url = new URL(location.href)
  if (!url.searchParams.has(param)) return
  if (url.searchParams.get(param) === 'off') optIn()
  else optOut()
  url.searchParams.delete(param)
  try {
    history.replaceState(history.state, '', url.pathname + url.search + url.hash)
  } catch {
    /* the param stays visible; harmless */
  }
}

/**
 * Why this page can never count, or null. Opting out isn't here: it can change while the
 * page is open, so it is checked on every send. `debug` skips the checks that only matter
 * for really sending (the live host, sendBeacon), so it shows its log on localhost.
 */
export function blocked(hosts: readonly string[], debug?: boolean, respectGPC?: boolean): Reason | null {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'no-browser'
  if (navigator.webdriver) return 'automated'
  if (respectGPC && (navigator as Navigator & { globalPrivacyControl?: boolean }).globalPrivacyControl === true) return 'gpc'
  if (debug) return null
  const h = location.hostname
  if (!hosts.some((x) => h === x || h === `www.${x}`)) return 'not-live'
  if (typeof navigator.sendBeacon !== 'function') return 'no-beacon'
  return null
}
