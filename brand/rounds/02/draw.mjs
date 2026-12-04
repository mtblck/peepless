// Peepless, round 2: Matt's picks drawn properly.
// 4 (a p whose bowl is a shut eye), 7 (the wordmark) and the two combined:
// the shut-eye p as both p's of the word, the e's left open.
//
//   LOGOWRIGHT=/path/to/logowright/skills/logo node draw.mjs
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const LW = process.env.LOGOWRIGHT || '/home/claude/mtblck/logowright/skills/logo'
const { loadFont, text, svg, write, rect, arcBand, limb, ellipse } = await import(join(LW, 'scripts/brand.mjs'))
const { union, subtract, intersect, bounds, solid, dilate, transform } = await import(join(LW, 'scripts/geometry.mjs'))

const here = dirname(fileURLToPath(import.meta.url))
const out = (f) => join(here, f)
const INK = '#14402F', ACCENT = '#E4572E'

const sora = await loadFont('Sora', 700)

// Split a text() outline into contours, marking counters (a contour inside another's box).
function contours(d) {
  const subs = d.split(/(?=M)/).filter((s) => s.trim())
  const bs = subs.map((s) => bounds(s))
  const inside = (a, b) => a.x >= b.x && a.y >= b.y && a.x + a.w <= b.x + b.w && a.y + a.h <= b.y + b.h
  return subs.map((s, i) => ({ d: s, b: bs[i], hole: bs.some((o, j) => j !== i && inside(bs[i], o)) }))
}

// The shut eye, sized from the p's counter box: a lid curve and lashes hanging down.
function eye(h, { lashes = 3 } = {}) {
  const u = h.w / 82.5 // drawn at 300 px, where the counter is 82.5 wide
  const cx = h.x + h.w / 2, cy = h.y + h.h / 2 - 2 * u
  const R = 50 * u, t = 13 * u, ocx = cx, ocy = cy - 34 * u
  const lid = arcBand(ocx, ocy, R, t, 22, 158)
  const angles = lashes === 3 ? [58, 90, 122] : lashes === 5 ? [42, 66, 90, 114, 138] : []
  const ls = angles.map((a) => {
    const r = (a * Math.PI) / 180
    return limb(ocx + (R - t / 2) * Math.cos(r), ocy + (R - t / 2) * Math.sin(r), ocx + (R + 18 * u) * Math.cos(r), ocy + (R + 18 * u) * Math.sin(r), 11 * u)
  })
  return { d: union(lid, ...ls), gap: 6 * u }
}

// A word (or a letter) with every p's counter filled and a shut eye in it.
// Returns ink (the letters, the eye cut out with a gap) and accent (the eye).
function shutP(str, size, opts = {}) {
  const t = text(sora, str, { size, tracking: opts.tracking || 0 })
  const cs = contours(t.d)
  const letters = [...str]
  // Which counters belong to p's: walk the glyphs and match counters by x.
  const pRanges = []
  letters.forEach((ch, i) => {
    if (ch !== 'p') return
    const a = text(sora, str.slice(0, i), { size, tracking: opts.tracking || 0 }).width
    pRanges.push([a, a + text(sora, 'p', { size }).width])
  })
  const isPHole = (c) => c.hole && pRanges.some(([a, b]) => c.b.x > a && c.b.x + c.b.w < b + 2)
  const eyes = cs.filter(isPHole).map((c) => eye(c.b, opts))
  const filled = solid(cs.filter((c) => !isPHole(c)).map((c) => c.d).join(''))
  const ink = subtract(filled, ...eyes.map((e) => dilate(e.d, e.gap)))
  const accent = union(...eyes.map((e) => e.d))
  return { ink, accent, t }
}

// The e's of "peep" half shut (sketch 7).
function shutE(d, idx) {
  const subs = d.split(/(?=M)/)
  return idx.map((i) => {
    const b = bounds(subs[i])
    return intersect(ellipse(b.x + b.w / 2, b.y + b.h / 2, b.w / 2 - 4, b.h / 2 - 4), rect(b.x, b.y, b.w, b.h * 0.46))
  })
}

function save(name, title, layers, { bg } = {}) {
  const all = union(...layers.map((l) => l.d).filter(Boolean)), b = bounds(all), p = 2
  const body = layers.filter((l) => l.d).map((l) => `<path d="${l.d}" fill="${l.fill}" fill-rule="evenodd"/>`).join('')
  write(out(name), svg({ w: b.w + p * 2, h: b.h + p * 2, title, bg, body: `<g transform="translate(${p - b.x} ${p - b.y})">${body}</g>` }))
  return out(name)
}

const files = []

// 1 · The mark: 4, refined, the eye in the accent.
const mark = shutP('p', 300)
files.push(save('1-mark.svg', 'Peepless mark', [{ d: mark.ink, fill: INK }, { d: mark.accent, fill: ACCENT }]))

// 2 · 4 + 7: the mark beside the wordmark with its e's half shut.
{
  const w = text(sora, 'peepless', { size: 120, tracking: -0.02 })
  const lids = shutE(w.d, [2, 3])
  const mb = bounds(union(mark.ink, mark.accent))
  const s = 150 / mb.h // mark height 150 vs word x-height ~ 68
  const m = (d) => transform(d, { x: -mb.x, y: -mb.y, s: 1 }) // normalise
  const mInk = transform(m(mark.ink), { s }), mAcc = transform(m(mark.accent), { s })
  const word = transform(union(solid(w.d), ...lids), { x: 150 * (mb.w / mb.h) + 44 - w.bbox.x1, y: 150 - 24 - 0 })
  files.push(save('2-lockup.svg', 'Peepless lockup', [{ d: mInk, fill: INK }, { d: mAcc, fill: ACCENT }, { d: word, fill: INK }]))
}

// 3 · Combined: both p's shut-eye p's, the e's open. Three lashes.
const combo = shutP('peepless', 120, { tracking: -0.02 })
files.push(save('3-wordmark.svg', 'Peepless wordmark', [{ d: combo.ink, fill: INK }, { d: combo.accent, fill: ACCENT }]))

// 4 · Combined, lid only (no lashes): calmer, holds better small.
const calm = shutP('peepless', 120, { tracking: -0.02, lashes: 0 })
files.push(save('4-wordmark-lid.svg', 'Peepless wordmark, lid only', [{ d: calm.ink, fill: INK }, { d: calm.accent, fill: ACCENT }]))

// 5 · Combined in one colour, to prove the eye isn't relying on the accent.
files.push(save('5-wordmark-mono.svg', 'Peepless wordmark, one colour', [{ d: union(combo.ink, combo.accent), fill: '#000' }]))

// 6 · Combined on the dark ground.
files.push(save('6-wordmark-dark.svg', 'Peepless wordmark, dark', [{ d: combo.ink, fill: '#F6F1E7' }, { d: combo.accent, fill: '#F2734D' }], { bg: undefined }))

execFileSync('node', [join(LW, 'scripts/render.mjs'), ...files, '--sheet', out('round-2.png'), '--title', 'Peepless · round 2 · 4, 7 and the two combined'], { stdio: 'inherit' })
