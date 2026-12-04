// Peepless: privacy-first analytics ("analytics that doesn't peep").
// The mark is a closed eye in a ring: lid, five lashes and ring all one stroke
// weight (18 on a 256 grid). The wordmark is Sora 700 with the e's of "peep"
// half shut, their upper counters filled like heavy lids.
// Locked in round 6 (rounds/06, cell 5).
//
//   LOGOWRIGHT=/path/to/logowright/skills/logo node draw.mjs
//   node $LOGOWRIGHT/scripts/export.mjs brand.json
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const LW = process.env.LOGOWRIGHT || '/home/claude/mtblck/logowright/skills/logo'
const { loadFont, text, svg, write, rect, circle, ellipse, arcBand, limb, polar } = await import(join(LW, 'scripts/brand.mjs'))
const { union, subtract, intersect, bounds, solid, transform } = await import(join(LW, 'scripts/geometry.mjs'))

const here = dirname(fileURLToPath(import.meta.url))
const out = (f) => join(here, f)

export const C = { orange: '#C94A1A', ember: '#EE6A3C', cream: '#F6F1E7', ink: '#1A1411', pine: '#1F5A45', sand: '#E8DCC8' }

const rad = (a) => (a * Math.PI) / 180
// ── The mark, 256 grid ──
// Ring: radius 116, band 18. Eye: the lid is an arc of radius 76 centered at
// (128, 67), band 18, from 28° to 152° with round ends; five lashes 18 wide and
// 22 long, 20° apart, radial from the lid's center.
const W = 18
export function eye({ w = W, r = 76, len = 22, spread = 80, cx = 128, cy = 67 } = {}) {
  const a0 = 28
  const ends = [a0, 180 - a0].map((a) => circle(...polar(cx, cy, r - w / 2, a), w / 2))
  const angles = [0, 1, 2, 3, 4].map((i) => 90 - spread / 2 + (spread / 4) * i)
  const lashes = angles.map((a) => limb(cx + (r - w / 2) * Math.cos(rad(a)), cy + (r - w / 2) * Math.sin(rad(a)), cx + (r + len) * Math.cos(rad(a)), cy + (r + len) * Math.sin(rad(a)), w))
  return union(arcBand(cx, cy, r, w, a0, 180 - a0), ...ends, subtract(union(...lashes), circle(cx, cy, r - w)))
}
const ring = subtract(circle(128, 128, 116), circle(128, 128, 116 - W))
export const markD = transform(union(ring, eye()), { x: -12, y: -12 }) // trimmed to 232 × 232
const M = 232

// ── The wordmark ──
const sora = await loadFont('Sora', 700)
const SIZE = 120
const t = text(sora, 'peepless', { size: SIZE, tracking: -0.02 })
const subs = t.d.split(/(?=M)/)
// Contours 2 and 3 are the two e's of "peep" (Sora's e is one contour); fill the top 46 % of each.
const lids = [2, 3].map((i) => {
  const b = bounds(subs[i])
  return intersect(ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2 - 4, b.h / 2 - 4), rect(b.x, b.y, b.w, b.h * 0.46))
})
const wordRaw = union(solid(t.d), ...lids)
const wb = bounds(wordRaw)
export const wordD = transform(wordRaw, { x: -wb.x, y: -wb.y })
const WW = wb.w, WH = wb.h
const baseline = -wb.y // baseline's y inside the trimmed word box
const xh = t.xHeight

const el = (d, fill) => `<path d="${d}" fill="${fill}" fill-rule="evenodd"/>`
const place = (d, x, y, s = 1) => transform(transform(d, { s }), { x, y })

// Horizontal: mark 150 tall; word at its drawn size, x-height centered on the mark; gap 0.3 of the mark.
function horizontal(fill) {
  const H = 150, s = H / M, gap = H * 0.3
  const wy = H / 2 + xh / 2 - baseline
  const top = Math.min(0, wy), bottom = Math.max(H, wy + WH)
  const m = place(markD, 0, -top, s), w = place(wordD, H + gap, wy - top)
  return { w: H + gap + WW, h: bottom - top, body: el(m, fill) + el(w, fill) }
}
// Stacked: mark 200 wide, the word 1.6 times its width centered under it, a gap of 0.22 of the mark.
function stacked(fill) {
  const S = 200, s = S / M, gap = S * 0.22, ws = (S * 1.6) / WW, ww = WW * ws, wh = WH * ws, Wd = Math.max(S, ww)
  const m = place(markD, (Wd - S) / 2, 0, s), w = place(wordD, (Wd - ww) / 2, S + gap, ws)
  return { w: Wd, h: S + gap + wh, body: el(m, fill) + el(w, fill) }
}
const save = (file, l, title = 'Peepless') => write(out(file), svg({ w: l.w, h: l.h, title, body: l.body }))

for (const [suffix, fill] of [['', C.orange], ['-dark', C.ember]]) {
  save(`mark${suffix}.svg`, { w: M, h: M, body: el(markD, fill) })
  save(`logo-horizontal${suffix}.svg`, horizontal(fill))
  save(`logo-stacked${suffix}.svg`, stacked(fill))
  save(`wordmark${suffix}.svg`, { w: WW, h: WH, body: el(wordD, fill) })
}
// App-icon art: the mark in cream, for the orange tile.
save('mark-cream.svg', { w: M, h: M, body: el(markD, C.cream) })
// Favicon: on a 16 px tab the ring and eye together are too fine, so the tile is
// the ring: an orange rounded square with the eye alone in cream, drawn heavier.
{
  const e = eye({ w: 26, r: 80, len: 26, spread: 84 }), b = bounds(e)
  const s = 168 / b.w, ee = transform(transform(e, { s }), { x: 128 - (b.x + b.w / 2) * s, y: 136 - (b.y + b.h / 2) * s })
  write(out('favicon.svg'), svg({ w: 256, h: 256, title: 'Peepless', body: `<rect width="256" height="256" rx="56" fill="${C.orange}"/>` + el(ee, C.cream) }))
}

write(
  out('brand.json'),
  JSON.stringify(
    {
      name: 'Peepless',
      shortName: 'Peepless',
      tagline: "Analytics that doesn't peep.",
      about:
        'Peepless counts what small apps want to know (how many people came, from where, and whether they used the thing) and keeps daily totals only. No cookie, no visitor ID, no IP address, so there is nothing about anyone to leak and no cookie banner to show.\n\nThe mark is a closed eye in a ring: it counts without looking.',
      construction:
        'On a 256 grid, in one stroke weight of 18: a ring of radius 116, and a closed eye whose lid is an arc of radius 76 from 28° to 152° with round ends, with five lashes 22 long, 20° apart, radial from the lid’s center.',
      website: 'mattblack.space/tools/peepless',
      colors: [
        { name: 'Ember', hex: C.orange, role: 'primary', usage: 'The logo, the wordmark, headings and the brand field.' },
        { name: 'Pine', hex: C.pine, role: 'accent', usage: 'One highlight per layout, such as a link, a rule or a chart line; never the logo.' },
        { name: 'Cream', hex: C.cream, role: 'paper', usage: 'Backgrounds, and the logo on Ember.' },
        { name: 'Night', hex: C.ink, role: 'dark', usage: 'Dark backgrounds and body text.' },
        { name: 'Glow', hex: C.ember, role: 'support', usage: 'The logo on Night, where Ember is too dim.' },
      ],
      type: {
        display: { family: 'Sora', weight: 700 },
        text: { family: 'Inter', weight: 400 },
      },
      logos: {
        mark: { file: 'mark.svg', dark: 'mark-dark.svg', minWidth: 16 },
        horizontal: { file: 'logo-horizontal.svg', dark: 'logo-horizontal-dark.svg', minWidth: 120 },
        stacked: { file: 'logo-stacked.svg', dark: 'logo-stacked-dark.svg', minWidth: 72 },
        wordmark: { file: 'wordmark.svg', dark: 'wordmark-dark.svg', minWidth: 96 },
      },
      icon: { file: 'mark-cream.svg', background: C.orange, favicon: 'favicon.svg' },
      clearSpace: 0.25,
      direction: {
        words: ['honest', 'friendly', 'sharp'],
        pairs: { tone: 'between', era: 'between', volume: 'quiet', finish: 'engineered' },
        references: { like: [], avoid: ['Plausible', 'PostHog'] },
        lives: 'web',
        weirdness: 2,
      },
      legal: { owner: 'mtblck', codeLicense: 'MIT', contact: 'https://github.com/mtblck/peepless/issues' },
      portfolio: {
        cover: 'portfolio/cover.svg',
        mobile: 'portfolio/cover-mobile.svg',
        alt: 'Identical round figures with no faces walk in a line through a dark doorway, while on the wall beside it chalk tally marks in groups of five count them.',
      },
      exports: 'all',
      out: 'dist',
    },
    null,
    2
  ) + '\n'
)
