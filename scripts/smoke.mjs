// Loads the built server entry in plain Node, the way a host would, and counts one beacon.
// Then runs the built CLI against a stand-in Supabase and endpoint on localhost.
import { execFile } from 'node:child_process'
import { createServer } from 'node:http'
import { promisify } from 'node:util'
import { createHandler, memoryStore } from 'peepless/server'

const store = memoryStore()
const handler = createHandler({ projects: { demo: { origin: 'https://demo.test' } }, store })
const res = await handler(new Request('https://demo.test/api/peepless', { method: 'POST', headers: { origin: 'https://demo.test' }, body: '{"project":"demo","event":"human"}' }))
if (res.status !== 204 || [...store.totals.values()][0] !== 1) throw new Error(`smoke failed: ${res.status}`)
console.log('peepless/server loads and counts in Node', process.version)

// A stand-in for Supabase's two functions, and the beacon endpoint at /api/peepless.
const today = new Date().toISOString().slice(0, 10)
const server = createServer(async (req, res) => {
  let body = ''
  for await (const chunk of req) body += chunk
  const url = new URL(req.url, 'http://localhost')
  if (url.pathname === '/api/peepless') {
    const r = await handler(new Request(url, { method: req.method, headers: req.headers, body }))
    res.writeHead(r.status).end(await r.text())
  } else if (req.headers.apikey !== 'sb_secret_smoke') res.writeHead(401).end('{}')
  else if (url.pathname === '/rest/v1/rpc/peepless_counts')
    res.writeHead(200, { 'content-type': 'application/json' }).end(JSON.stringify(url.searchParams.get('offset') === '0' || !url.searchParams.has('offset') ? [
      { day: today, project: 'demo', counter: 'visit', count: 3 },
      { day: today, project: 'demo', counter: 'from:search', count: 3 },
    ] : []))
  else if (url.pathname === '/rest/v1/rpc/peepless_add') res.writeHead(204).end()
  else res.writeHead(404).end()
})
await new Promise((r) => server.listen(0, '127.0.0.1', r))
const base = `http://127.0.0.1:${server.address().port}`
const cli = (args, key = 'sb_secret_smoke') =>
  promisify(execFile)(process.execPath, ['dist/cli.js', ...args], { env: { ...process.env, SUPABASE_URL: base, SUPABASE_SERVICE_ROLE_KEY: key } }).then(
    (r) => ({ code: 0, out: r.stdout }),
    (e) => ({ code: e.code, out: e.stdout }),
  )
try {
  const report = await cli(['report'])
  if (report.code !== 0 || !/demo,.*\n[\s\S]*Visits\s+3[\s\S]*search 3/.test(report.out)) throw new Error(`report failed:\n${report.out}`)
  // The stand-in endpoint takes https://demo.test only, so pretend the site is there.
  const good = await cli(['doctor', '--site', 'https://demo.test', '--endpoint', `${base}/api/peepless`, '--project', 'demo'])
  if (good.code !== 0 || !/All good/.test(good.out)) throw new Error(`doctor failed:\n${good.out}`)
  const badKey = await cli(['doctor'], 'sb_publishable_wrong')
  if (badKey.code !== 1 || !/refused the key/.test(badKey.out)) throw new Error(`doctor missed a bad key:\n${badKey.out}`)
  const badProject = await cli(['doctor', '--site', 'https://demo.test', '--endpoint', `${base}/api/peepless`, '--project', 'nope'])
  if (badProject.code !== 1 || !/404/.test(badProject.out)) throw new Error(`doctor missed a bad project:\n${badProject.out}`)
  console.log('npx peepless report and doctor run in Node', process.version)
} finally {
  server.close()
}
