// openapi.yaml is the contract for the beacon endpoint. This replays every request example
// in it against createHandler, so the spec and the code can't drift apart.
import { describe, expect, expectTypeOf, it } from 'vitest'
import { parse } from 'yaml'
import openapi from '../openapi.yaml?raw'
import type { Beacon } from './internal/wire'
import { createHandler, memoryStore, type HandlerOptions, type Store } from './server'

interface Example {
  summary: string
  value: unknown
  'x-headers'?: Record<string, string>
  'x-store'?: 'failing'
  'x-expect': { status: number; counters: string[] }
}

const spec = parse(openapi)
const path = spec.paths['/api/peepless']
const post = path.post
const examples = Object.entries(post.requestBody.content['text/plain'].examples as Record<string, Example>)
const config = post['x-example-config'] as Pick<HandlerOptions, 'projects'>
const SAFARI = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1'

async function replay(ex: Example, contentType = 'text/plain;charset=UTF-8') {
  const store = memoryStore()
  const failing: Store = { add: () => Promise.reject(new Error('down')) }
  const handler = createHandler({ projects: config.projects, store: ex['x-store'] === 'failing' ? failing : store })
  const res = await handler(
    new Request('https://example.com/api/peepless', {
      method: 'POST',
      headers: { origin: 'https://example.com', 'user-agent': SAFARI, 'content-type': contentType, ...ex['x-headers'] },
      body: typeof ex.value === 'string' ? ex.value : JSON.stringify(ex.value),
    }),
  )
  return { res, counters: [...store.totals.keys()].map((k) => k.split('|')[2]) }
}

describe('openapi.yaml', () => {
  it.each(examples)('example "%s" answers as documented', async (_name, ex) => {
    const { res, counters } = await replay(ex)
    expect(res.status).toBe(ex['x-expect'].status)
    expect(counters.sort()).toEqual([...ex['x-expect'].counters].sort())
    if (res.status === 204) expect(res.headers.get('access-control-allow-origin')).toBe('https://example.com')
    else expect(await res.json()).toMatchObject({ error: expect.any(String) })
  })

  it('has an example for every documented status, and documents every status the examples get', () => {
    const documented = Object.keys(post.responses).map(Number).sort()
    const exercised = [...new Set(examples.map(([, ex]) => ex['x-expect'].status))].sort()
    expect(exercised).toEqual(documented)
  })

  it('takes the same body as JSON, for fetch-based clients', async () => {
    const [, arrival] = examples.find(([name]) => name === 'arrival')!
    const { res, counters } = await replay(arrival, 'application/json')
    expect(res.status).toBe(204)
    expect(counters.sort()).toEqual([...arrival['x-expect'].counters].sort())
  })

  it('answers the preflight and 405 for other methods, as the path says', async () => {
    const handler = createHandler({ projects: config.projects, store: memoryStore() })
    const pre = await handler(new Request('https://example.com/api/peepless', { method: 'OPTIONS', headers: { origin: 'https://example.com' } }))
    expect(Object.keys(path.options.responses)).toEqual([String(pre.status)])
    expect(pre.headers.get('access-control-allow-methods')).toBe('POST')
    const get = await handler(new Request('https://example.com/api/peepless'))
    expect(get.status).toBe(405)
    expect(get.headers.get('allow')).toBe('POST, OPTIONS')
  })

  it('describes the same beacon fields the client sends', () => {
    const fields = ['event', 'project', 'ref', 'route', 'visit'] as const
    expect(Object.keys(spec.components.schemas.Beacon.properties).sort()).toEqual(fields)
    expectTypeOf<(typeof fields)[number]>().toEqualTypeOf<keyof Beacon>()
  })
})
