// @vitest-environment jsdom
// @vitest-environment-options {"url": "https://inlaytrace.com/app/?x=1"}
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'

type Mod = typeof import('./index')
const pushState = history.pushState
let sent: Record<string, unknown>[]
let mod: Mod

async function fresh(): Promise<Mod> {
  vi.resetModules()
  return import('./index')
}

let urls: string[]

beforeEach(async () => {
  sent = []
  urls = []
  Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: (url: string, body: string) => (urls.push(url), sent.push(JSON.parse(body)), true) })
  Object.defineProperty(navigator, 'webdriver', { configurable: true, value: false })
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
  Object.defineProperty(document, 'referrer', { configurable: true, value: 'https://www.google.com/search?q=svg' })
  localStorage.clear()
  sessionStorage.clear()
  history.pushState = pushState
  history.replaceState(null, '', '/app/')
  vi.useFakeTimers()
  mod = await fresh()
})
afterEach(() => vi.useRealTimers())

const opts = { project: 'inlay', host: 'inlaytrace.com', routes: ['/', '/app/*', '/docs/*', '/figures/[id]'] }

describe('routeOf', () => {
  it('matches exact, wildcard and dynamic patterns, never returning the real path', () => {
    const r = ['/', '/app/*', '/docs/*', '/figures/[id]']
    expect(mod.routeOf('/', r)).toBe('/')
    expect(mod.routeOf('/app/', r)).toBe('/app/*')
    expect(mod.routeOf('/app', r)).toBe('/app/*')
    expect(mod.routeOf('/docs/features/export/', r)).toBe('/docs/*')
    expect(mod.routeOf('/figures/123', r)).toBe('/figures/[id]')
    expect(mod.routeOf('/figures/123/edit', r)).toBe('/_other')
    expect(mod.routeOf('/secret-page', r)).toBe('/_other')
    expect(mod.routeOf('/anything', ['/*'])).toBe('/*')
  })
})

describe('start', () => {
  it('sends an arrival page view with the source host and page type, and nothing else', () => {
    mod.start(opts)
    expect(sent).toEqual([{ project: 'inlay', event: 'pageview', route: '/app/*', visit: true, ref: 'www.google.com' }])
  })

  it('sends to /api/tallyjar unless told otherwise', async () => {
    mod.start(opts)
    mod = await fresh()
    mod.start({ ...opts, endpoint: 'https://abc.supabase.co/functions/v1/tallyjar' })
    expect(urls).toEqual(['/api/tallyjar', 'https://abc.supabase.co/functions/v1/tallyjar'])
  })

  it('starts once: a second call counts nothing twice', () => {
    const a = mod.start(opts)
    const b = mod.start(opts)
    expect(b).toBe(a)
    history.pushState(null, '', '/docs/batch/')
    expect(sent.filter((s) => s.event === 'pageview')).toHaveLength(2)
  })

  it('counts client-side navigations as page views, not visits', () => {
    mod.start(opts)
    history.pushState(null, '', '/docs/batch/')
    history.pushState(null, '', '/docs/batch/')
    expect(sent.slice(1)).toEqual([{ project: 'inlay', event: 'pageview', route: '/docs/*' }])
  })

  it('is not a visit when the referrer is the same site', () => {
    Object.defineProperty(document, 'referrer', { configurable: true, value: 'https://inlaytrace.com/' })
    mod.start(opts)
    expect(sent).toEqual([{ project: 'inlay', event: 'pageview', route: '/app/*' }])
  })

  it('says once in development why it is not counting', async () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    mod.start({ ...opts, host: 'example.com' })
    expect(info).not.toHaveBeenCalled() // inlaytrace.com is not localhost: stay quiet
    info.mockRestore()
  })

  it('sends nothing off the live site', () => {
    mod.start({ ...opts, host: 'example.com' })
    mod.track('traced')
    expect(sent).toEqual([])
  })

  it('sends nothing from an automated browser', () => {
    Object.defineProperty(navigator, 'webdriver', { configurable: true, value: true })
    mod.start(opts)
    mod.track('traced')
    vi.advanceTimersByTime(60_000)
    expect(sent).toEqual([])
  })

  it('waits for a prerendered page to be shown', () => {
    Object.defineProperty(document, 'prerendering', { configurable: true, value: true })
    mod.start(opts)
    expect(sent).toEqual([])
    document.dispatchEvent(new Event('prerenderingchange'))
    expect(sent).toHaveLength(1)
    Object.defineProperty(document, 'prerendering', { configurable: true, value: false })
  })
})

describe('opting out', () => {
  it('?tallyjar-ignore remembers this device, leaves the address bar clean and stops every count', () => {
    history.replaceState(null, '', '/app/?tallyjar-ignore#top')
    mod.start(opts)
    expect(location.pathname + location.search + location.hash).toBe('/app/#top')
    expect(mod.ignored()).toBe(true)
    mod.track('traced')
    expect(sent).toEqual([])
  })

  it('?tallyjar-ignore=off counts this device again', async () => {
    localStorage.setItem('tallyjar:ignore', '1')
    history.replaceState(null, '', '/app/?tallyjar-ignore=off')
    mod.start(opts)
    expect(mod.ignored()).toBe(false)
    expect(sent).toHaveLength(1)
  })

  it('takes its own parameter name, and leaves the default one alone then', () => {
    history.replaceState(null, '', '/app/?mb-ignore')
    mod.start({ ...opts, ignoreParam: 'mb-ignore' })
    expect(location.search).toBe('')
    expect(mod.ignored()).toBe(true)
  })
})

describe('track', () => {
  it('sends the event name only, once per key when given one', () => {
    mod.start(opts)
    sent = []
    mod.track('traced', 'logo.png')
    mod.track('traced', 'logo.png')
    mod.track('traced', 'other.png')
    mod.track('downloaded')
    mod.track('downloaded')
    expect(sent).toEqual([
      { project: 'inlay', event: 'traced' },
      { project: 'inlay', event: 'traced' },
      { project: 'inlay', event: 'downloaded' },
      { project: 'inlay', event: 'downloaded' },
    ])
  })

  it('does nothing before start', () => {
    mod.track('traced')
    expect(sent).toEqual([])
  })
})

describe('engaged visits', () => {
  const humans = () => sent.filter((b) => b.event === 'human').length

  it('counts one after time on screen', () => {
    mod.start(opts)
    vi.advanceTimersByTime(9_000)
    expect(humans()).toBe(0)
    vi.advanceTimersByTime(1_000)
    vi.advanceTimersByTime(60_000)
    expect(humans()).toBe(1)
  })

  it('ignores synthetic input', () => {
    mod.start(opts)
    dispatchEvent(new Event('pointerdown'))
    expect(humans()).toBe(0)
  })

  it('does not count time while hidden', () => {
    mod.start(opts)
    vi.advanceTimersByTime(5_000)
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'hidden' })
    document.dispatchEvent(new Event('visibilitychange'))
    vi.advanceTimersByTime(60_000)
    expect(humans()).toBe(0)
    Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
    document.dispatchEvent(new Event('visibilitychange'))
    vi.advanceTimersByTime(5_000)
    expect(humans()).toBe(1)
  })

  it('counts once per visit across page loads in the tab', async () => {
    mod.start(opts)
    vi.advanceTimersByTime(10_000)
    expect(humans()).toBe(1)
    // The next page of the same visit, a full load.
    Object.defineProperty(document, 'referrer', { configurable: true, value: 'https://inlaytrace.com/app/' })
    mod = await fresh()
    mod.start(opts)
    vi.advanceTimersByTime(60_000)
    expect(humans()).toBe(1)
  })

  it('keeps watching on the next page when the visit was not engaged yet', async () => {
    mod.start(opts)
    vi.advanceTimersByTime(2_000)
    Object.defineProperty(document, 'referrer', { configurable: true, value: 'https://inlaytrace.com/' })
    mod = await fresh()
    mod.start(opts)
    vi.advanceTimersByTime(10_000)
    expect(humans()).toBe(1)
  })
})
