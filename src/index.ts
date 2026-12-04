/**
 * peepless: cookieless, privacy-first counts for a web app, sent to a counter
 * that keeps daily totals only (`peepless/server`, or any endpoint that takes
 * the same small JSON body; openapi.yaml describes it).
 *
 * What leaves the browser, and only on the app's real hostname: the project's
 * slug, an event name, and for page views whether this is an arrival from
 * another site, that site's hostname, and the page-type pattern the path
 * matches (never the path itself). No cookie, id, IP, URL or user agent is
 * kept; the counter stores daily totals only.
 *
 * Guards: nothing is sent from automated browsers (navigator.webdriver), from a
 * prerendered page nobody has seen yet, or from a device opted out with
 * `optOut()` or `?peepless-ignore` (undo with `optIn()` or `?peepless-ignore=off`).
 */
import type { Beacon } from './internal/wire'
import { routeOf } from './internal/routes'
import { blocked, get, isOptedOut, readIgnoreParam, set, storage, type Reason } from './internal/guards'

export { isOptedOut, optIn, optOut, type Reason } from './internal/guards'

export interface PeeplessOptions {
  /** The project's name as the counter knows it, e.g. "inlay": lowercase letters, digits and dashes. */
  project: string
  /**
   * The production hostname, e.g. "inlaytrace.com", or a list of them. "www." is allowed too.
   * Anywhere else (localhost, preview deployments), nothing is sent.
   */
  host: string | readonly string[]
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
  /**
   * Log each beacon to the console instead of sending it, on any host (localhost too).
   * For seeing that it works before deploying; never leave it on in production.
   */
  debug?: boolean
  /**
   * Campaign tags this site counts, the same list as the server's `campaigns`, lowercase. On a
   * visit whose address has ?ref=<tag> (or ?utm_source=<tag>), a listed tag is sent and any
   * other value is sent as "other", so a referral code or an email never leaves the browser.
   */
  campaigns?: readonly string[]
  /**
   * Send nothing from a browser with Global Privacy Control on. Default false: peepless keeps
   * nothing about a person, so there is nothing for GPC to opt out of, and honoring it undercounts.
   */
  respectGPC?: boolean
  /**
   * The path this app lives under when it shares its host with another, e.g. "/tools/tipjar/"
   * beside a site at "/". A page reached from the same host but outside this path then counts
   * as a visit (with that host as its referrer), as one from another site would. Default "/":
   * only another host's referrer makes a visit. Needs the browser's default Referrer-Policy (or
   * any that sends the path on same-origin links); under `origin` every page would look like an arrival.
   */
  base?: string
}

/** What `start` returns. `E` narrows `track` to the project's own event names. */
export interface Peepless<E extends string = string> {
  /** Count a "used it" event (one the counter lists for this project). With `key`, at most once per key per page load. */
  track(event: E, key?: string): void
  /** True while beacons are being sent from this page. */
  readonly counting: boolean
  /** Why nothing is being sent, or null while counting. */
  readonly reason: Reason | null
}

/** track() calls held until start(); more than this before start are dropped. */
const MAX_QUEUE = 20

let current: Peepless | null = null
let queue: [string, string | undefined][] | null = []

const off = (reason: Reason): Peepless => ({ track() {}, counting: false, reason })

/**
 * Starts counting: a page view now (or once a prerendered page is shown) and on
 * every client-side navigation, and one engaged visit per arrival. Call once;
 * later calls return the first one's result. `track` calls made before it are sent now.
 *
 *   const peepless = start<'signed_up' | 'exported'>({ project: 'my-app', host: 'example.com' })
 *   peepless.track('exported')
 */
export function start<E extends string = string>(opts: PeeplessOptions): Peepless<E> {
  if (typeof window === 'undefined') return off('no-browser')
  // A second call (React StrictMode, a hot reload, a stray import) would count every page twice.
  if (current) return current
  readIgnoreParam(opts.ignoreParam ?? 'peepless-ignore')
  const hosts = typeof opts.host === 'string' ? [opts.host] : opts.host
  const why = blocked(hosts, opts.debug, opts.respectGPC)
  if (why) {
    queue = null
    // One line in development, so "nothing shows up" isn't a mystery; silent everywhere else.
    if (/^(localhost|127\.0\.0\.1|\[::1\])$/.test(location.hostname)) console.info(`peepless: not counting here (${why}); it counts only on ${hosts.join(', ')}. Pass debug: true to see what it would send.`)
    return (current = off(why))
  }

  const endpoint = opts.endpoint ?? '/api/peepless'
  const doc = document as Document & { prerendering?: boolean }
  // Beacons from a prerendered page wait until someone sees it, and go if they ever do.
  const held: Omit<Beacon, 'project'>[] = []
  const send = (body: Omit<Beacon, 'project'>) => {
    if (doc.prerendering) return void held.push(body)
    // Checked per send, so opting out (or in) mid-session takes effect at once.
    if (isOptedOut()) return
    const beacon: Beacon = { project: opts.project, ...body }
    if (opts.debug) return console.info('peepless (debug, not sent):', endpoint, beacon)
    try {
      navigator.sendBeacon(endpoint, JSON.stringify(beacon))
    } catch {
      /* best effort */
    }
  }

  // Engaged visit: once per arrival, on the first real input or after time on screen.
  const session = storage('sessionStorage')
  // Per project: two apps on one origin (example.com/ and example.com/tools/x/) keep their own.
  const HUMAN_KEY = `peepless:human:${opts.project}`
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
      const since = Date.now()
      timer = setTimeout(engaged, Math.max(0, wait - shown))
      // Keep what was on screen before a hide.
      onHide = () => (shown += Date.now() - since)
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

  // "/app" and "/app/" are the same base; "/" (the default) holds every path on the host.
  const base = (opts.base ?? '/').replace(/\/*$/, '/')
  let arrival = true
  const view = () => {
    const body: Omit<Beacon, 'project'> = { event: 'pageview' }
    if (opts.routes) body.route = routeOf(location.pathname, opts.routes)
    if (arrival) {
      arrival = false
      let ref = ''
      let inside = true
      try {
        const from = new URL(document.referrer)
        ref = from.hostname
        inside = `${from.pathname}/`.startsWith(base)
      } catch {
        /* no referrer, or an odd one: counts as none */
      }
      if (ref !== location.hostname || !inside) {
        body.visit = true
        body.ref = ref
        const q = new URLSearchParams(location.search)
        const tag = (q.get('ref') || q.get('utm_source'))?.trim().toLowerCase()
        if (tag && opts.campaigns) body.via = opts.campaigns.includes(tag) ? tag : 'other'
      }
      // An opted-out device's visit isn't counted, so its engagement mustn't be either,
      // even if it opts back in on this page.
      if (!isOptedOut()) {
        if (body.visit) set(session, HUMAN_KEY, 'due')
        // A visit not yet engaged (this page or an earlier one in the tab) starts watching.
        // Without session storage, only the arrival page watches.
        const state = get(session, HUMAN_KEY)
        if (state === 'due' || (state === null && body.visit)) watch()
      }
    }
    send(body)
  }

  // What a navigation is (README, "What counts as a page view"): the path changed, through
  // pushState, replaceState or back/forward. A change to the query or hash alone is not one,
  // so hash routers count their first page only. A page restored from the back/forward
  // cache is shown again, so it counts, as the full reload it replaces would have.
  // Trailing slashes don't make a new page: a router that tidies /app into /app/ counts once.
  const here = () => location.pathname.replace(/(.)\/+$/, '$1')
  let path = here()
  const moved = () => {
    if (here() === path) return
    path = here()
    view()
  }
  for (const m of ['pushState', 'replaceState'] as const) {
    const original = history[m]
    history[m] = function (...args: Parameters<History['pushState']>) {
      original.apply(this, args)
      moved()
    }
  }
  addEventListener('popstate', moved)
  addEventListener('pageshow', (e) => e.persisted && view())

  if (doc.prerendering)
    doc.addEventListener(
      'prerenderingchange',
      () => {
        view()
        held.splice(0).forEach(send)
      },
      { once: true },
    )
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
    get counting() {
      return !this.reason
    },
    get reason() {
      return isOptedOut() ? 'opted-out' : opts.debug ? 'debug' : null
    },
  }
  const early = queue
  queue = null
  early?.forEach(([event, key]) => current!.track(event, key))
  return current
}

/**
 * Count a "used it" event through the counter `start` set up. Calls made before `start`
 * are held (up to 20) and sent once it runs; off the live site they are dropped.
 */
export function track(event: string, key?: string): void {
  if (current) current.track(event, key)
  else if (queue && typeof window !== 'undefined' && queue.length < MAX_QUEUE) queue.push([event, key])
}
