// The runtime smoke test: what peepless/server must do on any host. It takes the built module
// as an argument so the same code runs in Node, Deno, Bun and workerd (scripts/smoke-runtimes.mjs).
export async function smoke(p) {
  const store = p.memoryStore()
  const handler = p.createHandler({ projects: { demo: { origin: 'https://demo.test', events: ['done'], routes: ['/', '/docs/*'] } }, store })
  const beacon = (body, headers = {}) =>
    handler(new Request('https://demo.test/api/peepless', { method: 'POST', headers: { origin: 'https://demo.test', 'cf-ipcountry': 'DE', ...headers }, body: JSON.stringify(body) }))
  const statuses = [
    (await beacon({ project: 'demo', event: 'pageview', visit: true, ref: 'www.google.com', route: '/docs/*' })).status,
    (await beacon({ project: 'demo', event: 'done' })).status,
    (await beacon({ project: 'demo', event: 'nope' })).status,
    (await beacon({ project: 'demo', event: 'human' }, { 'user-agent': 'Googlebot/2.1' })).status,
  ]
  if (statuses.join() !== '204,204,400,204') throw new Error(`beacon statuses ${statuses}`)
  const day = new Date().toISOString().slice(0, 10)
  const stats = p.createStatsHandler({ store, token: 'a-smoke-test-token-long-enough' })
  const res = await stats(new Request(`https://demo.test/api/peepless/stats?project=demo&since=${day}&until=${day}`, { headers: { authorization: 'Bearer a-smoke-test-token-long-enough' } }))
  const s = await res.json()
  const want = { pageviews: 1, visits: 1, sources: { search: 1 }, countries: { de: 1 }, pages: { '/docs/*': 1 }, events: { done: 1 } }
  for (const [k, v] of Object.entries(want)) if (JSON.stringify(s[k]) !== JSON.stringify(v)) throw new Error(`stats ${k}: ${JSON.stringify(s[k])}`)
  return 'peepless/server counts and reads'
}
