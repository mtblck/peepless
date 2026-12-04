// Peepless, round 5: the closed eye on its own (4b-5), refined, and the
// wordmark with half-shut e's (1-7) beside it.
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
const ORANGE = '#C94A1A', CREAM = '#F6F1E7'
const sora = await loadFont('Sora', 700)

const rad = (a) => (a * Math.PI) / 180
// Lashes from a circle (cx, cy) between radii r0 and r1, at the given angles.
const lashes = (cx, cy, r0, r1, angles, w) => angles.map((a) => limb(cx + r0 * Math.cos(rad(a)), cy + r0 * Math.sin(rad(a)), cx + r1 * Math.cos(rad(a)), cy + r1 * Math.sin(rad(a)), w))

// The eyes, drawn on the 256 grid with the lid centred at x 128.
const eyes = {
  // Even lid with round ends, three lashes.
  line: () => {
    const cx = 128, cy = 34, r = 112, w = 20
    const ends = [30, 150].map((a) => circle(...polar(cx, cy, r - w / 2, a), w / 2))
    return union(arcBand(cx, cy, r, w, 30, 150), ...ends, subtract(union(...lashes(cx, cy, r - 6, r + 32, [64, 90, 116], 18)), circle(cx, cy, r - w)))
  },
  // Five finer lashes.
  five: () => {
    const cx = 128, cy = 34, r = 112, w = 18
    const ends = [28, 152].map((a) => circle(...polar(cx, cy, r - w / 2, a), w / 2))
    return union(arcBand(cx, cy, r, w, 28, 152), ...ends, subtract(union(...lashes(cx, cy, r - 6, r + 28, [52, 71, 90, 109, 128], 14)), circle(cx, cy, r - w)))
  },
  // A tapered lid (a crescent, thick in the middle, sharp at the corners), three lashes.
  taper: () => {
    const A = [128, 34, 112], B = [128, -6, 136] // A's bottom at 146, B's at 130: 16 thick in the middle
    const lid = intersect(subtract(circle(...A), circle(...B)), rect(0, 60, 256, 196))
    return union(lid, subtract(union(...lashes(128, 34, 100, 146, [66, 90, 114], 18)), circle(...B)))
  },
  // A tapered lid with heavier, shorter lashes: holds up best at 16 px.
  stout: () => {
    const lid = intersect(subtract(circle(128, 34, 112), circle(128, -14, 140)), rect(0, 60, 256, 196))
    return union(lid, subtract(union(...lashes(128, 34, 100, 140, [68, 90, 112], 22)), circle(128, -14, 140)))
  },
}

// Containers.
// Fit an eye inside a container: scaled to `k` of the grid and centred (a touch
// low, since the lid is the heavy part and sits on top).
const fit = (eye, k) => {
  const e = transform(eye, { s: k }), b = bounds(e)
  return transform(e, { x: 128 - (b.x + b.w / 2), y: 134 - (b.y + b.h / 2) })
}
const coin = (eye) => subtract(circle(128, 128, 116), fit(eye, 0.78))
const tile = (eye) => subtract(rect(12, 12, 232, 232, 56), fit(eye, 0.8))
const ringed = (eye) => union(subtract(circle(128, 128, 116), circle(128, 128, 96)), fit(eye, 0.66))

const cells = [
  ['1 coin, even lid', coin(eyes.line())],
  ['2 coin, five lashes', coin(eyes.five())],
  ['3 coin, tapered lid', coin(eyes.taper())],
  ['4 coin, stout', coin(eyes.stout())],
  ['5 tile, stout', tile(eyes.stout())],
  ['6 ring, line art', ringed(eyes.line())],
  ['7 eye alone, tapered', eyes.taper()],
]
const files = cells.map(([title, d], i) => {
  const b = bounds(d), p = 2
  const f = out(`${i + 1}.svg`)
  write(f, svg({ w: b.w + p * 2, h: b.h + p * 2, title: `Peepless eye ${title}`, body: `<path d="${d}" fill="#000" fill-rule="evenodd" transform="translate(${p - b.x} ${p - b.y})"/>` }))
  return f
})

// The wordmark from round 1 (sketch 7): the e's of "peep" half shut.
const w = text(sora, 'peepless', { size: 120, tracking: -0.02 })
const subs = w.d.split(/(?=M)/)
const lids = [2, 3].map((i) => {
  const b = bounds(subs[i])
  return intersect(ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2 - 4, b.h / 2 - 4), rect(b.x, b.y, b.w, b.h * 0.46))
})
const word = union(solid(w.d), ...lids)

// Horizontal lockups in colour: an orange coin with a cream eye, orange word.
function lockup(name, markD, title) {
  const mb = bounds(markD), H = 150, s = H / mb.h
  const m = transform(markD, { x: -mb.x, y: -mb.y })
  const mark = transform(m, { s })
  const wb = bounds(word), xh = w.xHeight
  // Centre the word's x-height on the mark; gap a third of the mark.
  const wx = H * (mb.w / mb.h) + H * 0.3 - wb.x, wy = H / 2 + xh / 2
  const wd = transform(word, { x: wx, y: wy })
  const all = union(mark, wd), b = bounds(all), p = 2
  const disc = name.includes('tile') ? rect(0, 0, H * (mb.w / mb.h), H, 0) : circle(H / 2, H / 2, H / 2 - 0.5)
  const body = `<path d="${disc}" fill="${CREAM}"/><path d="${mark}" fill="${ORANGE}" fill-rule="evenodd"/><path d="${wd}" fill="${ORANGE}"/>`
  const f = out(name)
  write(f, svg({ w: b.w + p * 2, h: b.h + p * 2, title, body: `<g transform="translate(${p - b.x} ${p - b.y})">${body}</g>` }))
  return f
}
files.push(lockup('8-lockup-stout.svg', cells[3][1], 'Peepless lockup, stout coin'))
files.push(lockup('9-lockup-taper.svg', cells[2][1], 'Peepless lockup, tapered coin'))

execFileSync('node', [join(LW, 'scripts/render.mjs'), ...files, '--sheet', out('round-5.png'), '--title', 'Peepless - round 5 - the closed eye refined, with the half-shut wordmark'], { stdio: 'inherit' })
