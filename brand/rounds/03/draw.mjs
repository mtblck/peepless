// Peepless, round 3: the combined wordmark (shut-eye p as both p's, e's open).
// Matt's notes on round 2: the eye back where round 1 had it (lower and right in
// the bowl), its fill and outline merged into one shape, orange letters and a
// cream eye.
//
//   LOGOWRIGHT=/path/to/logowright/skills/logo node draw.mjs
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const LW = process.env.LOGOWRIGHT || '/home/claude/mtblck/logowright/skills/logo'
const { loadFont, text, svg, write, arcBand, limb } = await import(join(LW, 'scripts/brand.mjs'))
const { union, subtract, bounds, solid } = await import(join(LW, 'scripts/geometry.mjs'))

const here = dirname(fileURLToPath(import.meta.url))
const out = (f) => join(here, f)
const ORANGE = '#C94A1A', CREAM = '#F6F1E7', DARK = '#1A1411', ORANGE_DARK = '#EE6A3C'

const sora = await loadFont('Sora', 700)

function contours(d) {
  const subs = d.split(/(?=M)/).filter((s) => s.trim())
  const bs = subs.map((s) => bounds(s))
  const inside = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h
  return subs.map((s, i) => ({ d: s, b: bs[i], hole: bs.some((o, j) => j !== i && inside(bs[i], o)) }))
}

// The shut eye, placed as in round 1 (from the p's outline box and x-height),
// one solid shape: lid and lashes as thick as round 2's eye plus its gap.
function eye(b, xHeight, baseline, { weight = 1 } = {}) {
  const u = b.h / 275 // the round-1 p at 300 px is about 275 tall
  const cx = b.x + b.w * 0.6, cy = baseline - xHeight / 2
  const ocx = cx, ocy = cy - 30 * u, R = 56 * u, t = 22 * u * weight
  const lid = arcBand(ocx, ocy, R, t, 24, 156)
  const lashes = [56, 90, 124].map((a) => {
    const r = (a * Math.PI) / 180, w = 20 * u * weight
    return limb(ocx + (R - t / 2) * Math.cos(r), ocy + (R - t / 2) * Math.sin(r), ocx + (R + 16 * u) * Math.cos(r), ocy + (R + 16 * u) * Math.sin(r), w)
  })
  return union(lid, ...lashes)
}

// A word with every p's counter filled and a shut eye cut into it.
function shutP(str, size, opts = {}) {
  const tracking = opts.tracking || 0
  const t = text(sora, str, { size, tracking })
  const cs = contours(t.d)
  const pRanges = []
  ;[...str].forEach((ch, i) => {
    if (ch !== 'p') return
    const a = text(sora, str.slice(0, i), { size, tracking }).width + (i ? tracking * size : 0)
    pRanges.push([a - 1, a + text(sora, 'p', { size }).width + 1])
  })
  const inP = (c) => pRanges.some(([a, b]) => c.b.x >= a && c.b.x + c.b.w <= b)
  const pHoles = cs.filter((c) => c.hole && inP(c))
  const pOuters = cs.filter((c) => !c.hole && inP(c))
  const eyes = pOuters.map((c) => eye(c.b, t.xHeight, 0, opts))
  const filled = solid(cs.filter((c) => !pHoles.includes(c)).map((c) => c.d).join(''))
  return { ink: subtract(filled, ...eyes), eye: union(...eyes) }
}

function save(name, title, layers, bg) {
  const all = union(...layers.map((l) => l.d)), b = bounds(all), p = bg ? 24 : 2
  const body = layers.map((l) => `<path d="${l.d}" fill="${l.fill}" fill-rule="evenodd"/>`).join('')
  write(out(name), svg({ w: b.w + p * 2, h: b.h + p * 2, title, bg, body: `<g transform="translate(${p - b.x} ${p - b.y})">${body}</g>` }))
  return out(name)
}

const mark = shutP('p', 300)
const word = shutP('peepless', 120, { tracking: -0.02 })
const files = [
  save('1-mark.svg', 'Peepless mark', [{ d: mark.ink, fill: ORANGE }, { d: mark.eye, fill: CREAM }]),
  save('2-wordmark.svg', 'Peepless wordmark', [{ d: word.ink, fill: ORANGE }, { d: word.eye, fill: CREAM }]),
  save('3-wordmark-cream.svg', 'Peepless wordmark on cream', [{ d: word.ink, fill: ORANGE }, { d: word.eye, fill: CREAM }], CREAM),
  save('4-wordmark-dark.svg', 'Peepless wordmark, dark', [{ d: word.ink, fill: ORANGE_DARK }, { d: word.eye, fill: CREAM }], DARK),
  save('5-wordmark-mono.svg', 'Peepless wordmark, one colour', [{ d: word.ink, fill: '#000' }]),
  save('6-mark-tile.svg', 'Peepless icon tile', [{ d: mark.ink, fill: CREAM }, { d: mark.eye, fill: ORANGE }], ORANGE),
]
execFileSync('node', [join(LW, 'scripts/render.mjs'), ...files, '--sheet', out('round-3.png'), '--title', 'Peepless · round 3 · eye back in place, one cream shape, orange letters'], { stdio: 'inherit' })
