// The stats folio, on sample data until the site counts itself with the read API (0.3).
// Seeded: the shape is the same on every load, over the 30 UTC days ending today.
import { $, esc, fmt } from './lib'

let seed = 7
const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647
const DAY = 864e5
const now = new Date()
const end = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate())
const SPIKE = 13
const days: { day: string; pv: number; vi: number; hu: number }[] = []
for (let i = 0; i < 30; i++) {
  const d = new Date(end - (29 - i) * DAY)
  const weekend = d.getUTCDay() === 0 || d.getUTCDay() === 6
  let pv = Math.round((380 + i * 6) * (weekend ? 0.62 : 1) * (0.85 + rnd() * 0.3))
  if (i === SPIKE) pv = 2380
  if (i === SPIKE + 1) pv = 1210
  if (i === SPIKE + 2) pv = 690
  const vi = Math.round(pv * (i === SPIKE ? 0.62 : 0.41) * (0.92 + rnd() * 0.12))
  const hu = Math.round(vi * (i === SPIKE ? 0.58 : 0.73) * (0.94 + rnd() * 0.1))
  days.push({ day: d.toISOString().slice(0, 10), pv, vi, hu })
}
const label = (day: string, year = false) =>
  new Date(day + 'T00:00:00Z').toLocaleDateString('en-GB', { day: 'numeric', month: 'short', ...(year ? { year: 'numeric' } : {}), timeZone: 'UTC' })
$('#range').textContent = `${label(days[0].day)} to ${label(days[29].day, true)}`
$('#since').textContent = days[0].day
$('#until').textContent = days[29].day

const T = { pv: 0, vi: 0, hu: 0 }
for (const d of days) {
  T.pv += d.pv
  T.vi += d.vi
  T.hu += d.hu
}
$('#kpis').innerHTML = [
  ['Pageviews', fmt(T.pv), '30 days'],
  ['Visits', fmt(T.vi), `${fmt(Math.round((T.pv / T.vi) * 10) / 10)} pages a visit`],
  ['Humans', fmt(T.hu), 'engaged visits'],
  ['Human ÷ visit', `${Math.round((T.hu / T.vi) * 100)}%`, 'visits with a real tap or 10 s'],
]
  .map(([a, b, c]) => `<div><dt>${a}</dt><dd>${b}</dd><small>${c}</small></div>`)
  .join('')

const share = (tot: number, arr: [string, number][]) => {
  let left = tot
  return arr.map(([k, p], i) => {
    const n = i === arr.length - 1 ? left : Math.round(tot * p)
    left -= n
    return [k, n] as [string, number]
  })
}
const SRC = share(T.vi, [['from:search', 0.29], ['from:hn', 0.19], ['from:direct', 0.18], ['from:github', 0.1], ['from:ai', 0.08], ['from:reddit', 0.05], ['from:bluesky', 0.04], ['from:x', 0.03], ['from:other', 0.04]])
const CTY = share(T.vi, [['country:us', 0.3], ['country:de', 0.11], ['country:gb', 0.09], ['country:in', 0.06], ['country:fr', 0.05], ['country:nl', 0.04], ['country:ca', 0.04], ['country:xx', 0.03], ['country:…', 0.28]])
const PG = share(T.pv, [['page:/', 0.36], ['page:/setup/', 0.2], ['page:/reference/', 0.12], ['page:/demo/', 0.1], ['page:/docs/*', 0.08], ['page:/counters/', 0.05], ['page:/privacy/', 0.04], ['page:/stats/', 0.03], ['page:other', 0.02]])
const EV: [string, number][] = [['copied_install', 412], ['sent_demo_beacon', 288], ['copied_prompt', 176], ['copied_privacy_text', 94]]

function bars(rows: [string, number][], quiet = false) {
  const max = Math.max(...rows.map((r) => r[1]))
  const body = rows
    .map(([k, n]) =>
      k === 'country:…'
        ? `<tr><td class="k muted" colspan="2">41 more countries</td><td class="n">${fmt(n)}</td></tr>`
        : `<tr><td class="k">${esc(k)}</td><td class="b"><div class="bar${quiet ? ' q' : ''}" style="width:${((n / max) * 100).toFixed(1)}%"></div></td><td class="n">${fmt(n)}</td></tr>`,
    )
    .join('')
  return `<thead><tr><th>counter</th><th></th><th class="n">30 days</th></tr></thead><tbody>${body}</tbody><tfoot><tr><td colspan="2">Total</td><td class="n">${fmt(rows.reduce((s, r) => s + r[1], 0))}</td></tr></tfoot>`
}
$('#tSources').innerHTML = bars(SRC)
$('#tCountries').innerHTML = bars(CTY)
$('#tPages').innerHTML = bars(PG, true)
$('#tEvents').innerHTML = bars(EV, true)

const chart = $('#chart')
chart.setAttribute('aria-label', `Daily pageviews, visits and humans over 30 days, with a spike on ${label(days[SPIKE].day)}`)
function draw() {
  const W = chart.clientWidth
  const H = chart.clientHeight
  if (!W) return
  const m = { l: 44, r: 8, t: 16, b: 28 }
  const iw = W - m.l - m.r
  const ih = H - m.t - m.b
  const max = 2500
  const y = (n: number) => m.t + ih - (n / max) * ih
  const bw = iw / days.length
  let s = ''
  for (const t of [0, 500, 1000, 1500, 2000, 2500])
    s += `<line x1="${m.l}" x2="${W - m.r}" y1="${y(t)}" y2="${y(t)}" stroke="${t === 0 ? 'var(--ink)' : 'var(--rule)'}"/><text x="${m.l - 8}" y="${y(t) + 4}" text-anchor="end">${fmt(t)}</text>`
  days.forEach((d, i) => {
    const x = m.l + i * bw + bw * 0.14
    const w = bw * 0.72
    s += `<rect x="${x}" y="${y(d.pv)}" width="${w}" height="${y(0) - y(d.pv)}" fill="var(--ink)" opacity=".18"/><rect x="${x}" y="${y(d.vi)}" width="${w}" height="${y(0) - y(d.vi)}" fill="var(--ember)"/><rect x="${x - 1}" y="${y(d.hu) - 1.5}" width="${w + 2}" height="3" fill="var(--ink)"/>`
    if (i % (W < 520 ? 10 : 7) === 0) s += `<text x="${x + w / 2}" y="${H - 8}" text-anchor="middle">${label(d.day)}</text>`
  })
  const sx = m.l + SPIKE * bw + bw / 2
  const sy = y(days[SPIKE].pv)
  const ax = Math.min(W - m.r - 170, sx + bw * 2.2)
  s += `<line x1="${sx + bw * 0.5}" y1="${sy + 6}" x2="${ax - 4}" y2="${sy + 10}" stroke="var(--ember)"/><text x="${ax}" y="${sy + 14}" style="fill:var(--ink)">${label(days[SPIKE].day)}: on the HN front page</text>`
  chart.innerHTML = `<svg viewBox="0 0 ${W} ${H}" aria-hidden="true">${s}</svg>`
}
new ResizeObserver(draw).observe(chart)
addEventListener('themechange', draw)
