// Real-browser check of the built site: serves dist with the production headers from
// vercel.json (vite preview), opens every page at desktop and phone widths in both
// themes, and fails on console errors, CSP violations, failed requests or sideways
// scrolling. Screenshots go to verify-shots/ for a look. Pass a URL to check a deployment.
//   npm run build && npm run verify
//   npm run verify -- https://mattblack.space/tools/peepless/
import { mkdirSync } from 'node:fs'
import { resolve } from 'node:path'
import { chromium } from 'playwright'
import { preview } from 'vite'

const site = resolve(import.meta.dirname, '..')
const shots = resolve(site, 'verify-shots')
mkdirSync(shots, { recursive: true })

let server
let base = process.argv[2]?.replace(/\/?$/, '/')
if (!base) {
  server = await preview({ root: site, configFile: resolve(site, 'vite.config.ts'), preview: { port: 4321, strictPort: false } })
  base = server.resolvedUrls.local[0].replace(/\/$/, '')
  base = base.endsWith('/tools/peepless') ? `${base}/` : `${base}/tools/peepless/`
}
const PAGES = ['', 'setup/', 'demo/', 'reference/', 'counters/', 'privacy/', 'stats/', 'docs/readme/', 'docs/llms/', 'docs/changelog/', 'docs/security/', 'docs/semver/', 'docs/migrating/']
const VIEWS = [
  ['desktop', { width: 1440, height: 900 }],
  ['phone', { width: 390, height: 844 }],
]

const day = (i) => new Date(Date.now() - (29 - i) * 864e5).toISOString().slice(0, 10)
const STATS = {
  since: day(0), until: day(29), pageviews: 900, visits: 300, humans: 210,
  sources: { search: 120, direct: 100, hn: 80 }, campaigns: {}, countries: { us: 150, de: 40, others: 110 },
  pages: { '/tools/peepless/': 500, '/tools/peepless/setup/': 400 }, events: { copied_install: 30 },
  days: Array.from({ length: 30 }, (_, i) => ({ day: day(i), pageviews: 30, visits: 10, humans: 7 })),
}

const browser = await chromium.launch()
const problems = []
for (const scheme of ['light', 'dark']) {
  for (const [name, viewport] of VIEWS) {
    const ctx = await browser.newContext({ viewport, colorScheme: scheme, deviceScaleFactor: 1 })
    const page = await ctx.newPage()
    // vite preview has no functions: answer the stats endpoint the way api/stats.ts does, so the live path is drawn.
    await page.route('**/tools/peepless/api/stats/', (r) => r.fulfill({ json: STATS }))
    let where = ''
    page.on('console', (m) => m.type() === 'error' && problems.push(`${where}: console: ${m.text()}`))
    page.on('pageerror', (e) => problems.push(`${where}: ${e.message}`))
    page.on('requestfailed', (r) => problems.push(`${where}: request failed: ${r.url()} ${r.failure()?.errorText}`))
    page.on('response', (r) => r.status() >= 400 && problems.push(`${where}: ${r.status()} ${r.url()}`))
    for (const p of PAGES) {
      where = `${scheme} ${name} /${p}`
      const res = await page.goto(base + p, { waitUntil: 'networkidle' })
      if (!res?.ok()) problems.push(`${where}: HTTP ${res?.status()}`)
      // Let the first slip get posted and shredded before measuring: the button comes back when it's done.
      if (p === '') await page.waitForFunction(() => document.querySelector('#postBtn') && !document.querySelector('#postBtn').disabled && document.querySelector('.stamp.in'), null, { timeout: 15000 })
      const wide = await page.evaluate(() => document.documentElement.scrollWidth > innerWidth)
      if (wide) problems.push(`${where}: scrolls sideways`)
      if (scheme === 'light' || p === '' || p === 'stats/')
        await page.screenshot({ path: `${shots}/${scheme}-${name}-${p.replace(/\//g, '_') || 'home'}.png`, fullPage: name === 'desktop' && p === '' })
    }
    // The demo answers through the real handler.
    where = `${scheme} ${name} demo`
    await page.goto(base + 'demo/')
    await page.selectOption('#dEvent', 'clicked_logo')
    await page.click('#demoForm button[type=submit]')
    const answered = await page.waitForFunction(() => document.querySelector('#rst')?.textContent === '400', null, { timeout: 3000 }).catch(() => null)
    if (!answered) problems.push(`${where}: an unlisted event didn't answer 400 (got ${await page.textContent('#rst')})`)
    // The stats page drew the endpoint's numbers, not the sample.
    where = `${scheme} ${name} stats`
    await page.goto(base + 'stats/', { waitUntil: 'networkidle' })
    if ((await page.textContent('#mode')) !== 'Live') problems.push(`${where}: the live numbers weren't shown`)
    await ctx.close()
  }
}

// The day counting began: the endpoint answers no whole days yet, and the page says so instead of drawing the sample.
{
  const page = await browser.newPage()
  const empty = { ...STATS, pageviews: 0, visits: 0, humans: 0, sources: {}, countries: {}, pages: {}, events: {}, days: [], since: day(29), until: day(28) }
  await page.route('**/tools/peepless/api/stats/', (r) => r.fulfill({ json: empty }))
  await page.goto(base + 'stats/', { waitUntil: 'networkidle' })
  if ((await page.textContent('#mode')) !== 'Live') problems.push('stats with no whole days: not shown as Live')
  if (!(await page.textContent('#chart'))?.includes('first whole day')) problems.push('stats with no whole days: the chart has no note')
  if (!(await page.textContent('#modeNote'))?.includes('Counting began')) problems.push('stats with no whole days: no note on when counting began')
  await page.close()
}

// The 404 page, served for an unknown path.
{
  const page = await browser.newPage()
  const res = await page.goto(base + 'no-such-folio/')
  if (!server && res?.status() !== 404) problems.push(`404: unknown path answered ${res?.status()}`)
  await page.close()
}

await browser.close()
await server?.close()
if (problems.length) {
  console.error(`verify failed:\n- ${[...new Set(problems)].join('\n- ')}`)
  process.exit(1)
}
console.log(`verify ok: ${PAGES.length} pages × ${VIEWS.length} widths × 2 themes, screenshots in verify-shots/`)
