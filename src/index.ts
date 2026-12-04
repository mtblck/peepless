/**
 * peepless: cookieless, privacy-first counts for a web app, sent to a counter
 * that keeps daily totals only (`peepless/server`, or any endpoint that takes
 * the same small JSON body).
 *
 * What leaves the browser, and only on the app's real hostname: the project's
 * slug, an event name, and for page views whether this is an arrival from
 * another site, that site's hostname, and the page-type pattern the path
 * matches (never the path itself). No cookie, id, IP, URL or user agent is
 * kept; the counter stores daily totals only.
 *
 * Guards: nothing is sent from automated browsers (navigator.webdriver), from a
 * prerendered page nobody has seen yet, or from a device opted out with
 * `?peepless-ignore` (undo with `?peepless-ignore=off`; the name is `ignoreParam`).
 */

export interface PeeplessOptions {
  /** The project's name as the counter knows it, e.g. "inlay": lowercase letters, digits and dashes. */
  project: string
  /** The production hostname, e.g. "inlaytrace.com" ("www." is allowed too). Anywhere else, nothing is sent. */
  host: string
  /**
   * Where the counts go. Default "/api/peepless", same-origin. A full URL (a Supabase
   * Edge Function, say) works too: the beacon is a plain-text POST, so no CORS preflight,
   * but a Content-Security-Policy must allow it in `connect-src`.
   */
  endpoint?: string
  /** The query parameter that opts a device out (`?name`) or back in (`?name=off`). Default "peepless-ignore". */
  ignoreParam?: string
  /**
   * Page-type patterns, the same list as the server's `routes`: "/" exact, "/docs/*" for
   * everything under /docs/, "/figures/[id]" for one dynamic segment. The first
   * match is sent; a path matching none is sent as "/_other". Leave out to send no route.
   */
  routes?: readonly string[]
  /** Count an engaged visit ("human") after this long on screen with no input. Default 10 s. */
  engagedAfterMs?: number
}

export interface Peepless {
  /** Count a "used it" event (one the counter lists for this project). With `key`, at most once per key per page load. */
  track(event: string, key?: string): void
}

const IGNORE_KEY = 'peepless:ignore'
const HUMAN_KEY = 'peepless:human'
const OTHER_ROUTE = '/_other'

const noop: Peepless = { track() {} }
let current: Peepless = noop
let started = false

/** Read or write storage without ever throwing (private windows, blocked site data). */
function storage(kind: 'localStorage' | 'sessionStorage'): Storage | null {
  try {
    return window[kind]
  } catch {
    return null
  }
}
function get(s: Storage | null, k: string): string | null {
  try {
    return s?.getItem(k) ?? null
  } catch {
    return null
  }
}
function set(s: Storage | null, k: string, v: string | null) {
  try {
    if (v === null) s?.removeItem(k)
    else s?.setItem(k, v)
  } catch {
    /* counts are best effort */
  }
}

export const DEFAULT_ENDPOINT = '/api/peepless'
export const DEFAULT_IGNORE_PARAM = 'peepless-ignore'

/** Reads `?peepless-ignore` (and `=off`), remembers it on this device, and takes it out of the address bar. */
export function readIgnoreParam(loc: Location = location, param = DEFAULT_IGNORE_PARAM): void {
  const url = new URL(loc.href)
  if (!url.searchParams.has(param)) return
  set(storage('localStorage'), IGNORE_KEY, url.searchParams.get(param) === 'off' ? null : '1')
  url.searchParams.delete(param)
  try {
    history.replaceState(history.state, '', url.pathname + url.search + url.hash)
  } catch {
    /* the param stays visible; harmless */
  }
}

/** True when this device asked not to be counted. */
export const ignored = () => get(storage('localStorage'), IGNORE_KEY) === '1'

/** The first pattern a path matches, "/_other" for none. Trailing slashes don't matter. */
export function routeOf(path: string, routes: readonly string[]): string {
  const clean = (p: string) => (p.length > 1 ? p.replace(/\/+$/, '') : p)
  const parts = clean(path).split('/')
  for (const pattern of routes) {
    if (pattern.endsWith('/*')) {
      const base = clean(pattern.slice(0, -2) || '/')
      const p = clean(path)
      if (base === '/' || p === base || p.startsWith(`${base}/`)) return pattern
      continue
    }
    const want = clean(pattern).split('/')
    if (want.length === parts.length && want.every((w, i) => (/^\[[^\]/]+\]$/.test(w) ? parts[i] !== '' : w === parts[i]))) return pattern
  }
  return OTHER_ROUTE
}

/** Why nothing would be sent here, or null when counting is on. */
export function blocked(host: string): string | null {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') return 'no browser'
  if (location.hostname !== host && location.hostname !== `www.${host}`) return 'not the live site'
  if (typeof navigator.sendBeacon !== 'function') return 'no sendBeacon'
  if (navigator.webdriver) return 'automated browser'
  if (ignored()) return 'this device is opted out'
  return null
}

/**
 * Starts counting: a page view now (or once a prerendered page is shown) and on
 * every client-side navigation, and one engaged visit per arrival. Call once.
 */
export function start(opts: PeeplessOptions): Peepless {
  if (typeof window === 'undefined') return noop
  // A second call (React StrictMode, a hot reload, a stray import) would count every page twice.
  if (started) return current
  started = true
  readIgnoreParam(location, opts.ignoreParam ?? DEFAULT_IGNORE_PARAM)
  const why = blocked(opts.host)
  if (why) {
    // One line in development, so "nothing shows up" isn't a mystery; silent everywhere else.
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) console.info(`peepless: not counting here (${why}); it counts only on ${opts.host}.`)
    return (current = noop)
  }

  const endpoint = opts.endpoint ?? DEFAULT_ENDPOINT
  const send = (body: Record<string, unknown>) => {
    // Checked per send, so opting out mid-session takes effect at once.
    if (ignored()) return
    try {
      navigator.sendBeacon(endpoint, JSON.stringify({ project: opts.project, ...body }))
    } catch {
      /* best effort */
    }
  }

  // Engaged visit: once per arrival, on the first real input or after time on screen.
  const session = storage('sessionStorage')
  let engagedPending = false
  const engaged = () => {
    if (!engagedPending) return
    engagedPending = false
    stopWatching()
    // Another page of this visit in the tab may have counted it already.
    if (get(session, HUMAN_KEY) === 'sent') return
    set(session, HUMAN_KEY, 'sent')
    send({ event: 'human' })
  }
  const onInput = (e: Event) => e.isTrusted && engaged()
  // Not scroll: a script's scrollTo fires a trusted scroll event too.
  const inputs = ['pointerdown', 'keydown', 'touchstart', 'wheel'] as const
  let shown = 0
  let timer: ReturnType<typeof setTimeout> | undefined
  const wait = opts.engagedAfterMs ?? 10_000
  const onVisibility = () => {
    clearTimeout(timer)
    if (document.visibilityState === 'visible') {
      const started = Date.now()
      timer = setTimeout(engaged, Math.max(0, wait - shown))
      // Keep what was on screen before a hide.
      onHide = () => (shown += Date.now() - started)
    } else onHide()
  }
  let onHide = () => {}
  const stopWatching = () => {
    clearTimeout(timer)
    inputs.forEach((t) => removeEventListener(t, onInput, true))
    document.removeEventListener('visibilitychange', onVisibility)
  }
  const watch = () => {
    engagedPending = true
    inputs.forEach((t) => addEventListener(t, onInput, { capture: true, passive: true }))
    document.addEventListener('visibilitychange', onVisibility)
    onVisibility()
  }

  let arrival = true
  let path = location.pathname
  const view = () => {
    const body: Record<string, unknown> = { event: 'pageview' }
    if (opts.routes) body.route = routeOf(location.pathname, opts.routes)
    if (arrival) {
      arrival = false
      let ref = ''
      try {
        ref = document.referrer ? new URL(document.referrer).hostname : ''
      } catch {
        /* an odd referrer counts as none */
      }
      if (ref !== location.hostname) {
        body.visit = true
        body.ref = ref
        set(session, HUMAN_KEY, 'due')
      }
      // A visit not yet engaged (this page or an earlier one in the tab) starts watching.
      // Without session storage, only the arrival page watches.
      const state = get(session, HUMAN_KEY)
      if (state === 'due' || (state === null && body.visit)) watch()
    }
    send(body)
  }
  const moved = () => {
    if (location.pathname === path) return
    path = location.pathname
    view()
  }
  const push = history.pushState
  history.pushState = function (...args: Parameters<History['pushState']>) {
    push.apply(this, args)
    moved()
  }
  addEventListener('popstate', moved)

  const doc = document as Document & { prerendering?: boolean }
  if (doc.prerendering) doc.addEventListener('prerenderingchange', view, { once: true })
  else view()

  const once = new Set<string>()
  current = {
    track(event, key) {
      if (key !== undefined) {
        if (once.has(`${event}:${key}`)) return
        once.add(`${event}:${key}`)
      }
      send({ event })
    },
  }
  return current
}

/** Count a "used it" event through the counter `start` set up; does nothing before it or off the live site. */
export const track = (event: string, key?: string) => current.track(event, key)
