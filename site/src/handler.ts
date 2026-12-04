// The demo and the home page's slips run peepless's real handler, built from the package's
// own source, against a store that only reports what it was asked to add. Nothing is sent.
import { createHandler, isBot, type Store } from '../../src/server.ts'

export const PROJECT = 'peepless-site'
export const ORIGIN = 'https://mattblack.space'
export const ROUTES = ['/', '/setup/', '/demo/', '/reference/', '/counters/', '/privacy/', '/stats/', '/docs/*']
export const EVENTS = ['copied_install', 'copied_prompt', 'copied_privacy_text', 'sent_demo_beacon']

let added: string[] | null = null
const store: Store = {
  async add(_project, counters) {
    added = [...counters]
  },
}
const handler = createHandler({ projects: { [PROJECT]: { origin: ORIGIN, events: EVENTS, routes: ROUTES } }, store })

export interface Visitor {
  origin: string
  ua: string
  country?: string
  address: string
}
export interface Result {
  status: number
  error: string | null
  counters: string[]
  /** Answered 204 but wrote nothing: why. */
  dropped: 'bot' | 'rate limit' | null
}

/** POSTs a beacon body to the handler as the given visitor's browser would, and reports what it did. */
export async function send(body: Record<string, unknown>, v: Visitor): Promise<Result> {
  added = null
  // A standalone Headers object may carry Origin and User-Agent; a browser Request would drop them.
  const headers = new Headers({ origin: v.origin, 'content-type': 'text/plain;charset=UTF-8', 'user-agent': v.ua, 'x-forwarded-for': v.address })
  if (v.country) headers.set('x-vercel-ip-country', v.country.toUpperCase())
  const raw = JSON.stringify(body)
  const req = { method: 'POST', headers, text: async () => raw } as unknown as Request
  const res = await handler(req)
  const error = res.status === 204 ? null : ((await res.json().catch(() => ({}))) as { error?: string }).error ?? null
  const counters = added ?? []
  const dropped = res.status === 204 && !added ? (isBot(v.ua) ? 'bot' : 'rate limit') : null
  return { status: res.status, error, counters, dropped }
}
