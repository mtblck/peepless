// Runs scripts/smoke-core.mjs against the built dist/server.js. With no argument, in whatever
// runtime runs this file (node, deno run --allow-read, bun). With "workerd", inside Cloudflare's
// runtime through Miniflare (from Node).
import { smoke } from './smoke-core.mjs'

const runtime = globalThis.Deno ? `Deno ${Deno.version.deno}` : globalThis.Bun ? `Bun ${Bun.version}` : `Node ${process.version}`

if (globalThis.process?.argv?.[2] === 'workerd') {
  const { readFile } = await import('node:fs/promises')
  const { Miniflare } = await import('miniflare')
  const mf = new Miniflare({
    modules: [
      { type: 'ESModule', path: 'worker.mjs', contents: `import * as p from './server.js'; import { smoke } from './smoke-core.mjs'; export default { async fetch() { try { return new Response(await smoke(p)) } catch (e) { return new Response(String(e?.stack ?? e), { status: 500 }) } } }` },
      { type: 'ESModule', path: 'server.js', contents: await readFile(new URL('../dist/server.js', import.meta.url), 'utf8') },
      { type: 'ESModule', path: 'smoke-core.mjs', contents: await readFile(new URL('./smoke-core.mjs', import.meta.url), 'utf8') },
    ],
    compatibilityDate: '2026-07-01',
  })
  try {
    const res = await mf.dispatchFetch('https://demo.test/')
    const text = await res.text()
    if (!res.ok) throw new Error(`workerd: ${text}`)
    console.log(`${text} in workerd`)
  } finally {
    await mf.dispose()
  }
} else {
  console.log(`${await smoke(await import('../dist/server.js'))} in ${runtime}`)
}
