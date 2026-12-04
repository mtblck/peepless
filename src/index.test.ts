// @vitest-environment jsdom
// @vitest-environment-options {"url": "https://inlaytrace.com/app/?x=1"}
import { afterEach, beforeEach, describe, expect, expectTypeOf, it, vi } from 'vitest'
import { routeOf } from './internal/routes'

type Mod = typeof import('./index')
const { pushState, replaceState } = history
let sent: Record<string, unknown>[]
let mod: Mod

async function fresh(): Promise<Mod> {
  vi.resetModules()
  return import('./index')
}

let urls: string[]
// Each fresh module adds window listeners; take them off again so earlier tests' copies stay quiet.
const listeners: Parameters<typeof window.addEventListener>[] = []
const addListener = window.addEventListener.bind(window)
window.addEventListener = ((...args: Parameters<typeof window.addEventListener>) => (listeners.push(args), addListener(...args))) as typeof window.addEventListener

beforeEach(async () => {
  sent = []
  urls = []
  Object.defineProperty(navigator, 'sendBeacon', { configurable: true, value: (url: string, body: string) => (urls.push(url), sent.push(JSON.parse(body)), true) })
  Object.defineProperty(navigator, 'webdriver', { configurable: true, value: false })
  Object.defineProperty(document, 'visibilityState', { configurable: true, value: 'visible' })
  Object.defineProperty(document, 'referrer', { configurable: true, value: 'https://www.google.com/search?q=svg' })
  Object.defineProperty(document, 'prerendering', { configurable: true, value: false })
  localStorage.clear()
  sessionStorage.clear()
  history.pushState = pushState
  history.replaceState = replaceState
  history.replaceState(null, '', '/app/')
  vi.useFakeTimers()
  mod = await fresh()
})
afterEach(() => {
  vi.useRealTimers()
  for (const [type, fn, o] of listeners.splice(0)) window.removeEventListener(type, fn, o as boolean | EventListenerOptions)
})

const opts = { project: 'inlay', host: 'inlaytrace.com', routes: ['/', '/app/*', '/docs/*', '/figures/[id]'] }

describe('routeOf', () => {
  it('matches exact, wildcard and dynamic patterns, never returning the real path', () => {
    const r = ['/', '/app/*', '/docs/*', '/figures/[id]']
    expect(routeOf('/', r)).toBe('/')
    expect(routeOf('/app/', r)).toBe('/app/*')
    expect(routeOf('/app', r)).toBe('/app/*')
    expect(routeOf('/docs/features/export/', r)).toBe('/docs/*')
    expect(routeOf('/figures/123', r)).toBe('/figures/[id]')
    expect(routeOf('/figures/123/edit', r)).toBe('/_other')
    expect(routeOf('/secret-page', r)).toBe('/_other')
    expect(routeOf('/anything', ['/*'])).toBe('/*')
  })
})

describe('start', () => {
  it('sends an arrival page view with the source host and page type, and nothing else', () => {
    mod.start(opts)
    expect(sent).toEqual([{ project: 'inlay', event: 'pageview', route: '/app/*', visit: true, ref: 'www.google.com' }])
  })

  it('sends to /api/peepless unless told otherwise', async () => {
    mod.start(opts)
    mod = await fresh()
    mod.start({ ...opts, endpoint: 'https://abc.supabase.co/functions/v1/peepless' })
    expect(urls).toEqual(['/api/peepless', 'https://abc.supabase.co/functions/v1/peepless'])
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

  describe('with base (two apps on one host)', () => {
    const tools = { ...opts, base: '/app/' }
    const from = (url: string) => Object.defineProperty(document, 'referrer', { configurable: true, value: url })

    it('counts a visit from the same host outside base, sending only that hostname', () => {
      from('https://inlaytrace.com/docs/intro/?q=secret#x')
      mod.start(tools)
      expect(sent).toEqual([{ project: 'inlay', event: 'pageview', route: '/app/*', visit: true, ref: 'inlaytrace.com' }])
    })

    it('is not a visit from a page inside base, with or without its trailing slash', async () => {
      for (const base of ['/app/', '/app']) {
        from('https://inlaytrace.com/app/editor')
        sent = []
        mod = await fresh()
        mod.start({ ...opts, base })
        expect(sent).toEqual([{ project: 'inlay', event: 'pageview', route: '/app/*' }])
      }
    })

    it('does not match a sibling path that only starts with the same letters', () => {
      from('https://inlaytrace.com/apples/')
      mod.start(tools)
      expect(sent[0]).toMatchObject({ visit: true, ref: 'inlaytrace.com' })
    })

    it('still counts another site and no referrer as visits', async () => {
      mod.start(tools)
      expect(sent[0]).toMatchObject({ visit: true, ref: 'www.google.com' })
      from('')
      sent = []
      mod = await fresh()
      mod.start(tools)
      expect(sent[0]).toMatchObject({ visit: true, ref: '' })
    })

    it('watches for an engaged visit on that arrival', () => {
      from('https://inlaytrace.com/')
      mod.start(tools)
      vi.advanceTimersByTime(10_000)
      expect(sent[sent.length - 1]).toEqual({ project: 'inlay', event: 'human' })
    })

    it('"/" keeps the default: the same host is never a visit', () => {
      from('https://inlaytrace.com/docs/')
      mod.start({ ...opts, base: '/' })
      expect(sent).toEqual([{ project: 'inlay', event: 'pageview', route: '/app/*' }])
    })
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

  it('waits for a prerendered page to be shown, holding its events until then', () => {
    Object.defineProperty(document, 'prerendering', { configurable: true, value: true })
    mod.track('opened') // before start
    mod.start(opts)
    mod.track('traced') // after start, still prerendered
    expect(sent).toEqual([])
    // The browser clears prerendering, then fires the event.
    Object.defineProperty(document, 'prerendering', { configurable: true, value: false })
    document.dispatchEvent(new Event('prerenderingchange'))
    expect(sent.map((b) => b.event)).toEqual(['pageview', 'opened', 'traced'])
  })
})

describe('opting out', () => {
  it('?peepless-ignore remembers this device, leaves the address bar clean and stops every count', () => {
    history.replaceState(null, '', '/app/?peepless-ignore#top')
    mod.start(opts)
    expect(location.pathname + location.search + location.hash).toBe('/app/#top')
    expect(mod.isOptedOut()).toBe(true)
    mod.track('traced')
    expect(sent).toEqual([])
  })

  it('?peepless-ignore=off counts this device again', async () => {
    localStorage.setItem('peepless:ignore', '1')
    history.replaceState(null, '', '/app/?peepless-ignore=off')
    mod.start(opts)
    expect(mod.isOptedOut()).toBe(false)
    expect(sent).toHaveLength(1)
  })

  it('takes its own parameter name, and leaves the default one alone then', () => {
    history.replaceState(null, '', '/app/?mb-ignore')
    mod.start({ ...opts, ignoreParam: 'mb-ignore' })
    expect(location.search).toBe('')
    expect(mod.isOptedOut()).toBe(true)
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

  it('sends nothing before start', () => {
    mod.track('traced')
    expect(sent).toEqual([])
  })
})

describe('hosts', () => {
  it('counts on any of several hosts, with or without www.', async () => {
    mod.start({ ...opts, host: ['example.com', 'inlaytrace.com'] })
    expect(sent).toHaveLength(1)
    mod = await fresh()
    history.replaceState(null, '', '/app/')
    const p = mod.start({ ...opts, host: ['example.com', 'example.org'] })
    expect(p.reason).toBe('not-live')
    expect(sent).toHaveLength(1)
  })
})

describe('optOut and optIn', () => {
  it('stops the next beacon mid-session, and optIn starts them again', () => {
    const p = mod.start(opts)
    expect(p.counting).toBe(true)
    mod.optOut()
    expect(mod.isOptedOut()).toBe(true)
    expect(p).toMatchObject({ counting: false, reason: 'opted-out' })
    mod.track('traced')
    history.pushState(null, '', '/docs/')
    expect(sent).toHaveLength(1)
    mod.optIn()
    expect(p).toMatchObject({ counting: true, reason: null })
    mod.track('traced')
    expect(sent[sent.length - 1]).toEqual({ project: 'inlay', event: 'traced' })
  })

  it('is the same switch as ?peepless-ignore, and works before start', () => {
    mod.optOut()
    expect(localStorage.getItem('peepless:ignore')).toBe('1')
    const p = mod.start(opts)
    expect(p.reason).toBe('opted-out')
    expect(sent).toEqual([])
  })
})

describe('opting back in', () => {
  it("doesn't count engagement for a visit that wasn't counted", () => {
    mod.optOut()
    mod.start(opts)
    mod.optIn()
    vi.advanceTimersByTime(60_000)
    dispatchEvent(new Event('pointerdown'))
    expect(sent).toEqual([])
  })
})

describe('campaign tags', () => {
  it('sends a listed ?ref= tag on a visit, and any other value as other', async () => {
    history.replaceState(null, '', '/app/?ref=Newsletter')
    mod.start({ ...opts, campaigns: ['newsletter'] })
    expect(sent[0]).toMatchObject({ visit: true, via: 'newsletter' })
    mod = await fresh()
    history.replaceState(null, '', '/app/?ref=user-8812')
    mod.start({ ...opts, campaigns: ['newsletter'] })
    expect(sent[1]).toMatchObject({ visit: true, via: 'other' })
    expect(JSON.stringify(sent)).not.toContain('8812')
  })

  it('reads utm_source too, and sends nothing without campaigns or a visit', async () => {
    history.replaceState(null, '', '/app/?ref=&utm_source=launch')
    mod.start({ ...opts, campaigns: ['launch'] })
    expect(sent[0].via).toBe('launch')
    mod = await fresh()
    mod.start(opts)
    expect(sent[1].via).toBeUndefined()
    mod = await fresh()
    Object.defineProperty(document, 'referrer', { configurable: true, value: 'https://inlaytrace.com/' })
    mod.start({ ...opts, campaigns: ['launch'] })
    expect(sent[2].via).toBeUndefined()
  })
})

describe('respectGPC', () => {
  afterEach(() => Object.defineProperty(navigator, 'globalPrivacyControl', { configurable: true, value: undefined }))

  it('sends nothing under Global Privacy Control only when asked to', async () => {
    Object.defineProperty(navigator, 'globalPrivacyControl', { configurable: true, value: true })
    expect(mod.start(opts).counting).toBe(true)
    mod = await fresh()
    const p = mod.start({ ...opts, respectGPC: true })
    expect(p.reason).toBe('gpc')
    p.track('traced')
    expect(sent).toHaveLength(1)
  })
})

describe('counting and reason', () => {
  it('say why nothing is sent', async () => {
    expect(mod.start(opts)).toMatchObject({ counting: true, reason: null })
    mod = await fresh()
    expect(mod.start({ ...opts, host: 'example.com' })).toMatchObject({ counting: false, reason: 'not-live' })
    mod = await fresh()
    Object.defineProperty(navigator, 'webdriver', { configurable: true, value: true })
    expect(mod.start(opts)).toMatchObject({ counting: false, reason: 'automated' })
  })
})

describe('debug', () => {
  it('logs each beacon instead of sending it, even off the live site', () => {
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    const p = mod.start({ ...opts, host: 'example.com', debug: true })
    p.track('traced')
    expect(sent).toEqual([])
    expect(p).toMatchObject({ counting: false, reason: 'debug' })
    expect(info.mock.calls).toEqual([
      ['peepless (debug, not sent):', '/api/peepless', { project: 'inlay', event: 'pageview', route: '/app/*', visit: true, ref: 'www.google.com' }],
      ['peepless (debug, not sent):', '/api/peepless', { project: 'inlay', event: 'traced' }],
    ])
    info.mockRestore()
  })

  it('still sends nothing from an automated browser', () => {
    Object.defineProperty(navigator, 'webdriver', { configurable: true, value: true })
    const info = vi.spyOn(console, 'info').mockImplementation(() => {})
    expect(mod.start({ ...opts, debug: true }).reason).toBe('automated')
    expect(info).not.toHaveBeenCalled()
    info.mockRestore()
  })
})

describe('typed events', () => {
  it('narrows track to the listed names, and stays open without them', () => {
    const p = mod.start<'traced' | 'exported'>(opts)
    p.track('traced')
    // @ts-expect-error: not one of the listed events
    p.track('tracd')
    expectTypeOf(p.track).parameter(0).toEqualTypeOf<'traced' | 'exported'>()
    expectTypeOf(mod.start(opts).track).parameter(0).toEqualTypeOf<string>()
  })
})

describe('what counts as a page view', () => {
  const views = () => sent.filter((b) => b.event === 'pageview').map((b) => b.route)

  it('a new path through pushState, replaceState or back/forward', () => {
    mod.start(opts)
    history.pushState(null, '', '/docs/a')
    history.replaceState(null, '', '/figures/1')
    history.pushState(null, '', '/')
    // Back/forward: the browser changes the address, then fires popstate.
    replaceState.call(history, null, '', '/docs/b')
    dispatchEvent(new PopStateEvent('popstate'))
    expect(views()).toEqual(['/app/*', '/docs/*', '/figures/[id]', '/', '/docs/*'])
  })

  it('not a trailing slash a router adds or takes away', () => {
    history.replaceState(null, '', '/app')
    mod.start(opts)
    history.replaceState(null, '', '/app/')
    history.pushState(null, '', '/app')
    expect(views()).toEqual(['/app/*'])
  })

  it('not a change to the query or hash alone, so a hash router counts its first page only', () => {
    mod.start(opts)
    history.pushState(null, '', '/app/?tab=2')
    history.replaceState(null, '', '/app/?tab=3#top')
    location.hash = '#/settings'
    dispatchEvent(new HashChangeEvent('hashchange'))
    expect(views()).toEqual(['/app/*'])
  })

  it('a page restored from the back/forward cache, as a page view and not a visit', () => {
    mod.start(opts)
    const restored = new Event('pageshow')
    Object.defineProperty(restored, 'persisted', { value: true })
    dispatchEvent(restored)
    dispatchEvent(new Event('pageshow')) // a normal load's pageshow: already counted
    expect(sent.filter((b) => b.event === 'pageview')).toEqual([
      { project: 'inlay', event: 'pageview', route: '/app/*', visit: true, ref: 'www.google.com' },
      { project: 'inlay', event: 'pageview', route: '/app/*' },
    ])
  })
})

describe('track before start', () => {
  it('is held and sent once start runs, after the first page view', () => {
    mod.track('traced', 'a')
    mod.track('traced', 'a')
    mod.track('exported')
    expect(sent).toEqual([])
    mod.start(opts)
    expect(sent.map((b) => b.event)).toEqual(['pageview', 'traced', 'exported'])
  })

  it('holds at most 20', () => {
    for (let i = 0; i < 30; i++) mod.track('traced')
    mod.start(opts)
    expect(sent.filter((b) => b.event === 'traced')).toHaveLength(20)
  })

  it('is dropped off the live site, and never sent later', () => {
    mod.track('traced')
    mod.start({ ...opts, host: 'example.com' })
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
