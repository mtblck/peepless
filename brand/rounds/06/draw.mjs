// Peepless, round 6: Matt's pick from round 5, the ring (6), with five lashes like 2.
// Line art, so ring, lid and lashes try one shared stroke weight.
//
//   LOGOWRIGHT=/path/to/logowright/skills/logo node draw.mjs
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const LW = process.env.LOGOWRIGHT || '/home/claude/mtblck/logowright/skills/logo'
const { loadFont, text, svg, write, rect, circle, ellipse, arcBand, limb, polar } = await import(join(LW, 'scripts/brand.mjs'))
const { union, subtract, intersect, bounds, solid, transform } = await import(join(LW, 'scripts/geometry.mjs'))

const here = dirname(fileURLToPath(import.meta.url))
const out = (f) => join(here, f)
const ORANGE = '#C94A1A', CREAM = '#F6F1E7', DARK = '#1A1411', ORANGE_DARK = '#EE6A3C'
const rad = (a) => (a * Math.PI) / 180

// The shut eye with five lashes, drawn in place inside a ring centred on (128, 128).
function eye({ r = 76, w = 18, lw = w, len = 22, spread = 124, a0 = 28 }) {
  const cx = 128, cy = 67
  const ends = [a0, 180 - a0].map((a) => circle(...polar(cx, cy, r - w / 2, a), w / 2))
  const angles = [0, 1, 2, 3, 4].map((i) => 90 - spread / 2 + (spread / 4) * i)
  const ls = angles.map((a) => limb(cx + (r - w / 2) * Math.cos(rad(a)), cy + (r - w / 2) * Math.sin(rad(a)), cx + (r + len) * Math.cos(rad(a)), cy + (r + len) * Math.sin(rad(a)), lw))
  return union(arcBand(cx, cy, r, w, a0, 180 - a0), ...ends, subtract(union(...ls), circle(cx, cy, r - w)))
}
const ring = (w) => subtract(circle(128, 128, 116), circle(128, 128, 116 - w))
const squircle = (w) => subtract(rect(12, 12, 232, 232, 64), rect(12 + w, 12 + w, 232 - 2 * w, 232 - 2 * w, 64 - w))

const marks = [
  ['1 ring 20, eye as in round 5 (2)', union(ring(20), eye({ w: 12, lw: 9, len: 19, spread: 76 * 0 + 76 }))],
  ['2 one weight, 18', union(ring(18), eye({ w: 18, len: 22, spread: 80 }))],
  ['3 one weight, 24: holds best small', union(ring(24), eye({ r: 72, w: 24, len: 22, spread: 84 }))],
  ['4 one weight, 24, rounded square', union(squircle(24), eye({ r: 72, w: 24, len: 22, spread: 84 }))],
]
const files = marks.map(([title, d], i) => {
  const b = bounds(d), p = 2, f = out(`${i + 1}.svg`)
  write(f, svg({ w: b.w + p * 2, h: b.h + p * 2, title: `Peepless mark ${title}`, body: `<path d="${d}" fill="#000" fill-rule="evenodd" transform="translate(${p - b.x} ${p - b.y})"/>` }))
  return f
})

// The wordmark from round 1 (sketch 7): the e's of "peep" half shut.
const sora = await loadFont('Sora', 700)
const w = text(sora, 'peepless', { size: 120, tracking: -0.02 })
const subs = w.d.split(/(?=M)/)
const lids = [2, 3].map((i) => {
  const b = bounds(subs[i])
  return intersect(ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2 - 4, b.h / 2 - 4), rect(b.x, b.y, b.w, b.h * 0.46))
})
const word = union(solid(w.d), ...lids)

function lockup(name, markD, ink, bg, title) {
  const mb = bounds(markD), H = 150, s = H / mb.h
  const mark = transform(transform(markD, { x: -mb.x, y: -mb.y }), { s })
  const wb = bounds(word)
  const wd = transform(word, { x: H * (mb.w / mb.h) + H * 0.3 - wb.x, y: H / 2 + w.xHeight / 2 })
  const b = bounds(union(mark, wd)), p = bg ? 28 : 2
  const body = `<path d="${mark}" fill="${ink}" fill-rule="evenodd"/><path d="${wd}" fill="${ink}"/>`
  const f = out(name)
  write(f, svg({ w: b.w + p * 2, h: b.h + p * 2, title, bg, body: `<g transform="translate(${p - b.x} ${p - b.y})">${body}</g>` }))
  return f
}
files.push(lockup('5-lockup.svg', marks[1][1], ORANGE, undefined, 'Peepless lockup'))
files.push(lockup('6-lockup-dark.svg', marks[1][1], ORANGE_DARK, DARK, 'Peepless lockup, dark'))

execFileSync('node', [join(LW, 'scripts/render.mjs'), ...files, '--sheet', out('round-6.png'), '--title', 'Peepless - round 6 - the ring with five lashes'], { stdio: 'inherit' })
