// The stats folio: the site's own finished UTC days, up to 30 and none before counting began (COUNTED.since),
// from its public stats endpoint (api/stats.ts, readCounts and summarize). Until that endpoint answers,
// seeded sample data in the same shape, stamped as such.
import { COUNTED } from './counted'
import { $, esc, fmt } from './lib'

interface Day {
  day: string
  pageviews: number
  visits: number
  humans: number
}
interface Stats {
  since: string
  until: string
  pageviews: number
  visits: number
  humans: number
  sources: Record<string, number>
  campaigns: Record<string, number>
  countries: Record<string, number>
  pages: Record<string, number>
  events: Record<string, number>
  days: Day[]
}

const DAY = 864e5

/** Made-up numbers with the endpoint's shape, the same on every load. */
function sample(): Stats {
  let seed = 7
  const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
  const now = new Date()
  const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
  const days: Day[] = []
  for (let i = 0; i < 30; i++) {
    const d = new Date(end - (29 - i) * DAY)
    const weekend = d.getUTCDay() === 0 || d.getUTCDay() === 6
    let pv = Math.round((380 + i * 6) * (weekend ? 0.62 : 1) * (0.85 + rnd() * 0.3))
    if (i === 13) pv = 2380
    if (i === 14) pv = 1210
    if (i === 15) pv = 690
    const vi = Math.round(pv * (i === 13 ? 0.62 : 0.41) * (0.92 + rnd() * 0.12))
    const hu = Math.round(vi * (i === 13 ? 0.58 : 0.73) * (0.94 + rnd() * 0.1))
    days.push({ day: d.toISOString().slice(0, 10), pageviews: pv, visits: vi, humans: hu })
  }
  const sum = (k: keyof Omit<Day, 'day'>) => days.reduce((a, d) => a + d[k], 0)
  const T = { pageviews: sum('pageviews'), visits: sum('visits'), humans: sum('humans') }
  const share = (tot: number, arr: [string, number][]) => {
    let left = tot
    return Object.fromEntries(
      arr.map(([k, p], i) => {
        const n = i === arr.length - 1 ? left : Math.round(tot * p)
        left -= n
        return [k, n]
      }),
    )
  }
  return {
    since: days[0].day,
    until: days[29].day,
    ...T,
    sources: share(T.visits, [['search', 0.29], ['hn', 0.19], ['direct', 0.18], ['github', 0.1], ['ai', 0.08], ['reddit', 0.05], ['bluesky', 0.04], ['x', 0.03], ['other', 0.04]]),
    campaigns: {},
    countries: share(T.visits, [['us', 0.3], ['de', 0.11], ['gb', 0.09], ['in', 0.06], ['fr', 0.05], ['nl', 0.04], ['ca', 0.04], ['others', 0.31]]),
    pages: share(T.pageviews, [['/tools/peepless/', 0.36], ['/tools/peepless/setup/', 0.2], ['/tools/peepless/reference/', 0.12], ['/tools/peepless/demo/', 0.1], ['/tools/peepless/docs/*', 0.08], ['/tools/peepless/counters/', 0.05], ['/tools/peepless/privacy/', 0.04], ['/tools/peepless/stats/', 0.03], ['other', 0.02]]),
    events: { copied_install: 412, sent_demo_beacon: 288, copied_prompt: 176, copied_privacy_text: 94 },
    days,
  }
}

async function live(): Promise<Stats | null> {
  try {
    const r = await fetch(COUNTED.stats, { headers: { accept: 'application/json' } })
    if (!r.ok) return null
    const s = (await r.json()) as Stats
    return Array.isArray(s.days) ? s : null
  } catch {
    return null
  }
}

const label = (day: string, year = false) =>
  new Date(day + 'T00:00:00Z').toLocaleDateString('en-US', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' })

const real = await live()
const S = real ?? sample()
const days = S.days
$('#since').textContent = S.since
$('#until').textContent = S.until
const span = `${days.length} day${days.length === 1 ? '' : 's'}`
if (real) {
  $('#mode').textContent = 'Live'
  const began = S.since === COUNTED.since ? ` Counting began ${label(COUNTED.since, true)}, so there are ${span} so far.` : ''
  $('#modeNote').textContent = days.length
    ? `The real numbers for ${label(S.since)} to ${label(S.until, true)} (UTC), whole days only: today appears tomorrow.${began} Countries with fewer than 10 visits are folded into others.`
    : `Counting began ${label(COUNTED.since, true)}. Only whole UTC days are shown, so the first one appears after midnight UTC.`
} else {
  $('#mode').textContent = 'Sample data'
  $('#modeNote').textContent = `Made-up numbers for ${label(S.since)} to ${label(S.until, true)} (UTC), shown while the live numbers can't be read.`
}

$('#kpis').innerHTML = [
  ['Pageviews', fmt(S.pageviews), span],
  ['Visits', fmt(S.visits), S.visits ? `${fmt(Math.round((S.pageviews / S.visits) * 10) / 10)} pages a visit` : 'none yet'],
  ['Humans', fmt(S.humans), 'engaged visits'],
  ['Human ÷ visit', S.visits ? `${Math.round((S.humans / S.visits) * 100)}%` : '–', 'visits with a real tap or 10 s'],
]
  .map(([a, b, c]) => `<div><dt>${a}</dt><dd>${b}</dd><small>${c}</small></div>`)
  .join('')

const rows = (prefix: string, m: Record<string, number>) => Object.entries(m).map(([k, n]) => [k === 'others' ? k : `${prefix}${k}`, n] as [string, number])

function bars(rows: [string, number][], quiet = false) {
  if (!rows.length) return `<tbody><tr><td class="k muted" colspan="3">Nothing yet</td></tr></tbody>`
  const max = Math.max(...rows.map((r) => r[1]), 1)
  const body = rows
    .map(([k, n]) =>
      k === 'others'
        ? `<tr><td class="k muted" colspan="2">Other countries</td><td class="n">${fmt(n)}</td></tr>`
        : `<tr><td class="k">${esc(k)}</td><td class="b"><div class="bar${quiet ? ' q' : ''}" style="width:${((n / max) * 100).toFixed(1)}%"></div></td><td class="n">${fmt(n)}</td></tr>`,
    )
    .join('')
  return `<thead><tr><th>counter</th><th></th><th class="n">${span}</th></tr></thead><tbody>${body}</tbody><tfoot><tr><td colspan="2">Total</td><td class="n">${fmt(rows.reduce((s, r) => s + r[1], 0))}</td></tr></tfoot>`
}
$('#tSources').innerHTML = bars(rows('from:', S.sources))
$('#tCountries').innerHTML = bars(rows('country:', S.countries))
$('#tPages').innerHTML = bars(rows('page:', S.pages), true)
$('#tEvents').innerHTML = bars(rows('', S.events), true)

const chart = $('#chart')
const SPIKE = real ? -1 : 13
chart.setAttribute('aria-label', `Daily pageviews, visits and humans over ${span}${SPIKE >= 0 ? `, with a spike on ${label(days[SPIKE].day)}` : ''}`)
function draw() {
  const W = chart.clientWidth
  const H = chart.clientHeight
  if (!W) return
  if (!days.length) {
    chart.innerHTML = `<p class="muted" style="margin:0;padding:24px 0">The chart starts with the first whole day.</p>`
    return
  }
  const m = { l: 44, r: 8, t: 16, b: 28 }
  const iw = W - m.l - m.r
  const ih = H - m.t - m.b
  const top = Math.max(...days.map((d) => d.pageviews), 1)
  const step = [5, 10, 25, 50, 100, 250, 500, 1000, 2500, 5000, 10000, 25000, 50000].find((x) => x * 5 >= top) ?? Math.ceil(top / 5)
  const max = step * 5
  const y = (n: number) => m.t + ih - (n / max) * ih
  const bw = iw / days.length
  let s = ''
  for (const t of [0, 1, 2, 3, 4, 5].map((k) => k * step))
    s += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}" stroke="${t === 0 ? 'var(--ink)' : 'var(--rule)'}"/><text x="${m.l - 8}" y="${y(t) + 4}" text-anchor="end">${fmt(t)}</text>`
  days.forEach((d, i) => {
    const x = m.l + i * bw + bw * 0.14
    const w = bw * 0.72
    s += `<rect x="${x}" y="${y(d.pageviews)}" width="${w}" height="${y(0) - y(d.pageviews)}" fill="var(--ink)" opacity=".18"/><rect x="${x}" y="${y(d.visits)}" width="${w}" height="${y(0) - y(d.visits)}" fill="var(--ember)"/><rect x="${x - 1}" y="${y(d.humans) - 1.5}" width="${w + 2}" height="3" fill="var(--ink)"/>`
    if (i % (W < 520 ? 10 : 7) === 0) s += `<text x="${x + w / 2}" y="${H - 8}" text-anchor="middle">${label(d.day)}</text>`
  })
  if (SPIKE >= 0) {
    const sx = m.l + SPIKE * bw + bw / 2
    const sy = y(days[SPIKE].pageviews)
    const ax = Math.min(W - m.r - 170, sx + bw * 2.2)
    s += `<line x1="${sx + bw * 0.5}" y1="${sy + 6}" x2="${ax - 4}" y2="${sy + 10}" stroke="var(--ember)"/><text x="${ax}" y="${sy + 14}" style="fill:var(--ink)">${label(days[SPIKE].day)}: on the HN front page</text>`
  }
  chart.innerHTML = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${s}</svg>`
}
new ResizeObserver(draw).observe(chart)
addEventListener('themechange', draw)
