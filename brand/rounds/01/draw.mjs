// Peepless, round 1: nine unrefined sketches on a 3 × 3 grid, in black.
// Rows are structures (symbol, lettermark, wordmark); columns are weirdness 2, 3, 4.
//
//   LOGOWRIGHT=/path/to/logowright/skills/logo node draw.mjs
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const LW = process.env.LOGOWRIGHT || '/home/claude/mtblck/logowright/skills/logo'
const { loadFont, text, svg, write, rect, circle, ellipse, arcBand, limb, smooth, poly } = await import(join(LW, 'scripts/brand.mjs'))
const { union, subtract, intersect, bounds, solid, transform, bar, dilate } = await import(join(LW, 'scripts/geometry.mjs'))

const here = dirname(fileURLToPath(import.meta.url))
const out = (f) => join(here, f)

const sora = await loadFont('Sora', 700)
const mono = await loadFont('JetBrains Mono', 800)

// Subpaths of a text() outline, each with its bounds and whether it's a counter.
function contours(d) {
  const subs = d.split(/(?=M)/).filter((s) => s.trim())
  const bs = subs.map((s) => bounds(s))
  const inside = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h
  return subs.map((s, i) => ({ d: s, b: bs[i], hole: bs.some((o, j) => j !== i && inside(bs[i], o)) }))
}
// The word with the counters numbered in `shut` (left to right) filled in.
function shutCounters(d, shut) {
  const cs = contours(d)
  const holes = cs.filter((c) => c.hole).sort((a, b) => a.b.x - b.b.x)
  const drop = new Set(shut.map((i) => holes[i]))
  return { d: solid(cs.filter((c) => !drop.has(c)).map((c) => c.d).join('')), holes }
}

const cells = []

// 1 · Symbol · 2: a tally of five, one day's total: four strokes and the strike.
{
  const W = 26, H = 168, top = 44, xs = [52, 96, 140, 184]
  const strokes = xs.map((x) => rect(x - W / 2, top, W, H, W / 2))
  const strike = limb(28, 196, 228, 60, W)
  // A clear gap where the strike crosses, so the five strokes stay countable.
  cells.push(union(subtract(union(...strokes), dilate(strike, 9)), strike))
}

// 2 · Symbol · 3: a shut eye whose lashes are a bar chart: it counts without looking.
{
  const lid = arcBand(128, 20, 116, 20, 35, 145)
  const lens = [34, 58, 82, 58, 34]
  const lashes = lens.map((len, i) => {
    const x = 128 + (i - 2) * 34, y = 20 + Math.sqrt(116 ** 2 - (x - 128) ** 2) - 10
    return rect(x - 9, y, 18, len + 10, 3)
  })
  cells.push(union(lid, ...lashes))
}

// 3 · Symbol · 4: a peep (a chick) wearing a sleep mask.
{
  const body = smooth([[128, 40], [184, 60], [206, 120], [196, 186], [150, 220], [104, 220], [60, 190], [50, 128], [72, 62]])
  const tuft = union(limb(128, 46, 116, 20, 14), limb(132, 46, 148, 22, 14))
  const beak = poly([[196, 118], [236, 132], [196, 146]])
  const mask = union(ellipse(118, 104, 34, 20), ellipse(176, 104, 30, 20), rect(110, 96, 72, 16))
  const strap = rect(50, 98, 70, 12)
  const feet = union(limb(110, 214, 104, 240, 14), limb(146, 214, 152, 240, 14))
  const chick = union(body, tuft, beak, feet)
  cells.push(union(subtract(chick, dilate(union(mask, strap), 7)), mask))
}

// 4 · Lettermark · 2: a lowercase p whose bowl is a shut eye, lashes down.
{
  const p = text(sora, 'p', { size: 300 })
  const { d } = shutCounters(p.d, [0])
  const b = bounds(d)
  // Bowl centre: right part of the glyph, around x-height middle.
  const cx = b.x + b.w * 0.6, cy = -p.xHeight / 2
  const lid = arcBand(cx, cy - 30, 54, 12, 20, 160)
  const lashes = [55, 90, 125].map((a) => {
    const r = Math.PI * a / 180
    return limb(cx + 48 * Math.cos(r), cy - 30 + 48 * Math.sin(r), cx + 70 * Math.cos(r), cy - 30 + 70 * Math.sin(r), 10)
  })
  cells.push(subtract(d, lid, ...lashes))
}

// 5 · Lettermark · 3: a p whose counter is a door peephole, its swing cover shut.
{
  const p = text(sora, 'p', { size: 300 })
  const { d, holes } = shutCounters(p.d, [0])
  const h = holes[0].b
  const cx = h.x + h.w / 2, cy = h.y + h.h / 2, r = Math.min(h.w, h.h) / 2 + 6
  // The bowl is cut open as a lens; a round cover hangs from a pivot over it.
  const cover = union(circle(cx, cy + 6, r - 2), rect(cx - 6, cy - r - 14, 12, 30, 6))
  const open = subtract(d, circle(cx, cy, r + 10))
  cells.push(union(open, cover))
}

// 6 · Lettermark · 4: the p is a peep: its bowl a chick with a beak, eye shut, the stem its leg.
{
  const p = text(sora, 'p', { size: 300 })
  const { d } = shutCounters(p.d, [0])
  const b = bounds(d)
  const cx = b.x + b.w * 0.6, cy = -p.xHeight / 2, R = p.xHeight / 2
  const beak = poly([[b.x + b.w - 4, cy - 20], [b.x + b.w + 40, cy - 4], [b.x + b.w - 4, cy + 12]])
  const tuft = union(limb(cx - 6, cy - R + 4, cx - 18, cy - R - 26, 14), limb(cx + 2, cy - R + 4, cx + 18, cy - R - 24, 14))
  const eye = arcBand(cx + 14, cy - 26, 20, 9, 20, 160)
  cells.push(subtract(union(d, beak, tuft), eye))
}

// 7 · Wordmark · 2: "peepless" in Sora 700 with the e's of "peep" shut, like eyes.
{
  const w = text(sora, 'peepless', { size: 120, tracking: -0.02 })
  const subs = w.d.split(/(?=M)/)
  const es = [2, 3].map((i) => bounds(subs[i]))
  const lids = es.map((b) => intersect(ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2 - 4, b.h / 2 - 4), rect(b.x, b.y, b.w, b.h * 0.46)))
  cells.push(union(solid(w.d), ...lids))
}

// 8 · Wordmark · 3: "peep" redacted: knocked out of a black bar, then "less".
{
  const peep = text(sora, 'peep', { size: 120, tracking: -0.02 })
  const less = text(sora, 'less', { size: 120, tracking: -0.02, x: peep.width + 22 })
  const bar0 = rect(peep.bbox.x1 - 8, -peep.xHeight - 14, peep.bbox.w + 16, peep.xHeight + 28, 6)
  cells.push(union(subtract(bar0, solid(peep.d)), subtract(solid(peep.d), bar0), solid(less.d)))
}

// 9 · Wordmark · 4: the word is a door clicker's display, a tile per letter, button on top.
{
  const word = 'peepless', size = 96, step = 76, tile = 68
  const parts = [...word].map((ch, i) => {
    const t = text(mono, ch, { size, x: 0, y: 0 })
    const g = solid(t.d), b = bounds(g)
    const x = i * step, tileD = rect(x, -100, tile, 128, 12)
    return subtract(tileD, transform(g, { x: x + tile / 2 - (b.x + b.w / 2), y: -36 - (b.y + b.h / 2) }))
  })
  const button = union(rect(step * 6 + 8, -138, 52, 30, 10), rect(step * 6 + 24, -112, 20, 14))
  cells.push(union(...parts, button))
}

cells.forEach((d, i) => {
  const b = bounds(d), p = 2
  write(out(`${i + 1}.svg`), svg({ w: b.w + p * 2, h: b.h + p * 2, title: `Peepless sketch ${i + 1}`, body: `<path d="${d}" fill="#000" fill-rule="evenodd" transform="translate(${p - b.x} ${p - b.y})"/>` }))
})
execFileSync('node', [join(LW, 'scripts/render.mjs'), ...cells.map((_, i) => out(`${i + 1}.svg`)), '--sheet', out('round-1.png'), '--rows', 'Symbol,Lettermark,Wordmark', '--cols', 'Weirdness 2,Weirdness 3,Weirdness 4', '--title', 'Peepless · round 1 · nine unrefined sketches, pick one to three', '--mono'], { stdio: 'inherit' })
