// Loads the built server entry in plain Node, the way a host would, and counts one beacon.
import { createHandler, memoryStore } from 'peepless/server'

const store = memoryStore()
const handler = createHandler({ projects: { demo: { origin: 'https://demo.test' } }, store })
const res = await handler(new Request('https://demo.test/api/peepless', { method: 'POST', headers: { origin: 'https://demo.test' }, body: '{"project":"demo","event":"human"}' }))
if (res.status !== 204 || [...store.totals.values()][0] !== 1) throw new Error(`smoke failed: ${res.status}`)
console.log('peepless/server loads and counts in Node', process.version)
