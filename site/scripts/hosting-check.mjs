// Fails the build when the hosting setup drifts from what mattblack.space's proxy needs:
// files under dist/tools/peepless/, the tool's own CSP with script-src 'self', the redirects,
// and no inline scripts in any built page (they would be blocked by that CSP).
import { existsSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { join, resolve } from 'node:path'

const site = resolve(import.meta.dirname, '..')
const out = join(site, 'dist/tools/peepless')
const fail = []
const check = (ok, msg) => ok || fail.push(msg)

const v = JSON.parse(readFileSync(join(site, 'vercel.json'), 'utf8'))
check(v.outputDirectory === 'dist', 'vercel.json: outputDirectory must be "dist"')
const csp = v.headers?.find((h) => h.source === '/(.*)')?.headers.find((h) => h.key === 'Content-Security-Policy')?.value ?? ''
const scriptSrc = csp.match(/script-src ([^;]*)/)?.[1] ?? ''
check(scriptSrc.trim() === "'self'", `vercel.json: script-src must be exactly 'self' (is "${scriptSrc}")`)
check(/frame-ancestors 'none'/.test(csp), "vercel.json: CSP needs frame-ancestors 'none'")
const redirect = (from) => v.redirects?.some((r) => r.source === from && r.destination === '/tools/peepless/')
check(redirect('/') && redirect('/tools/peepless'), 'vercel.json: redirect / and /tools/peepless to /tools/peepless/')
// Pages are real files; the only rewrites send the site's own counter and stats paths to its functions.
check(
  (v.rewrites ?? []).every((r) => /^\/tools\/peepless\/api\/[a-z]+\/$/.test(r.source) && /^\/api\/[a-z]+$/.test(r.destination)),
  'vercel.json: rewrites only for /tools/peepless/api/<name>/ to /api/<name>; every page is a real file',
)

check(existsSync(join(out, 'index.html')), 'dist/tools/peepless/index.html is missing: is build.outDir still dist/tools/peepless?')
check(existsSync(join(site, 'dist/404.html')), 'dist/404.html is missing')

const pages = []
const walk = (d) => {
  for (const f of readdirSync(d)) {
    const p = join(d, f)
    if (statSync(p).isDirectory()) walk(p)
    else if (f.endsWith('.html')) pages.push(p)
  }
}
if (existsSync(out)) walk(out)
if (existsSync(join(site, 'dist/404.html'))) pages.push(join(site, 'dist/404.html'))
for (const p of pages) {
  const html = readFileSync(p, 'utf8')
  const rel = p.slice(site.length + 1)
  for (const tag of html.match(/<script\b[^>]*>/g) ?? []) check(/\bsrc=/.test(tag), `${rel}: inline <script> would be blocked by the CSP`)
  const markup = html.replace(/<pre[\s\S]*?<\/pre>/g, '')
  for (const m of markup.matchAll(/\b(?:src|href)="(\/[^"]*)"/g)) {
    check(m[1].startsWith('/tools/peepless/'), `${rel}: ${m[1]} is outside /tools/peepless/ and won't be proxied`)
  }
  check(!/https:\/\/fonts\.(googleapis|gstatic)\.com/.test(html), `${rel}: fonts must be self-hosted`)
}
check(pages.length >= 15, `expected at least 15 pages with dist/404.html, built ${pages.length}`)

if (fail.length) {
  console.error(`hosting:check failed:\n- ${fail.join('\n- ')}`)
  process.exit(1)
}
console.log(`hosting:check ok: ${pages.length} pages, CSP script-src 'self', no inline scripts`)
