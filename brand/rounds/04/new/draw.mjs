// Peepless, round 4b: nine new ideas, away from the shut-eye p.
// Rows: symbol, symbol, wordmark. Columns: weirdness 2, 3, 4.
//
//   LOGOWRIGHT=/path/to/logowright/skills/logo node draw.mjs
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const LW = process.env.LOGOWRIGHT || '/home/claude/mtblck/logowright/skills/logo'
const { loadFont, text, svg, write, rect, circle, arcBand, limb, poly } = await import(join(LW, 'scripts/brand.mjs'))
const { union, subtract, intersect, bounds, solid, transform, dilate, polyline, C } = await import(join(LW, 'scripts/geometry.mjs'))

const here = dirname(fileURLToPath(import.meta.url))
const out = (f) => join(here, f)
const sora = await loadFont('Sora', 700)
const cells = []

// 1 · Peephole with the blinds down: a door viewer whose glass is slats, and the
//     slats are a bar chart. (Weirdness 2)
{
  const ring = subtract(circle(128, 128, 112), circle(128, 128, 88))
  const lens = circle(128, 128, 76)
  const slats = [70, 104, 86, 130, 112].map((len, i) => rect(52, 62 + i * 28, len, 20, 0))
  cells.push(union(ring, intersect(lens, union(...slats))))
}

// 2 · A tally of people: four little figures (a head and a body each) struck
//     through by the fifth stroke. Counted, never known. (Weirdness 3)
{
  const people = [52, 100, 148, 196].map((x) => union(circle(x, 64, 18), rect(x - 16, 92, 32, 124, 16)))
  const strike = limb(24, 204, 232, 84, 26)
  cells.push(union(subtract(union(...people), dilate(strike, 9)), strike))
}

// 3 · Sleeping z's that grow like a bar chart: it's asleep, and the numbers go up. (Weirdness 4)
{
  const Z = (x, h, w) => polyline([[x, 236 - h], [x + w, 236 - h], [x, 236], [x + w, 236]], Math.max(16, h * 0.2))
  cells.push(union(Z(10, 56, 44), Z(80, 100, 64), Z(172, 150, 72)))
}

// 4 · A crowd of identical dots, the last row summed into one bar. (Weirdness 2)
{
  const dots = []
  for (let r = 0; r < 3; r++) for (let c = 0; c < 4; c++) dots.push(circle(56 + c * 48, 48 + r * 48, 18))
  cells.push(union(...dots, rect(38, 196, 180, 36, 18)))
}

// 5 · The shut eye on its own: a crescent lid with three lashes, as a coin. (Weirdness 3)
{
  const coin = circle(128, 128, 116)
  const lid = arcBand(128, 40, 112, 18, 30, 150)
  const lashes = [66, 90, 114].map((a) => {
    const r = (a * Math.PI) / 180
    return limb(128 + 100 * Math.cos(r), 40 + 100 * Math.sin(r), 128 + 140 * Math.cos(r), 40 + 140 * Math.sin(r), 16)
  })
  cells.push(subtract(coin, lid, ...lashes))
}

// 6 · A door clicker (the counter a doorman holds): a round body, a window of
//     digits, the button on top. It counts people, not persons. (Weirdness 4)
{
  const body = circle(128, 148, 100)
  const window = rect(64, 120, 128, 52, 10)
  const digits = [0, 1, 2, 3].map((i) => rect(72 + i * 30, 128, 22, 36, 4))
  const button = union(rect(108, 20, 40, 36, 8), rect(118, 50, 20, 10))
  const loop = subtract(circle(36, 92, 26), circle(36, 92, 12))
  cells.push(union(subtract(body, subtract(window, union(...digits))), button, loop))
}

// 7 · Wordmark: "peep" struck through with the tally's fifth stroke, then "less". (Weirdness 2)
{
  const w = text(sora, 'peepless', { size: 120, tracking: -0.02 })
  const peep = text(sora, 'peep', { size: 120, tracking: -0.02 })
  const word = solid(w.d)
  const strike = limb(peep.bbox.x1 - 6, -14, peep.bbox.x2 + 6, -62, 14)
  cells.push(union(subtract(word, dilate(strike, 6)), strike))
}

// 8 · Wordmark: the word seen through frosted blinds: two slits through the x-height. (Weirdness 3)
{
  const w = text(sora, 'peepless', { size: 120, tracking: -0.02 })
  const word = solid(w.d), b = w.bbox
  const slits = [-50, -26].map((y) => rect(b.x1 - 4, y, b.w + 8, 8))
  cells.push(subtract(word, ...slits))
}

// 9 · Wordmark: "peep" dozing: its letters sink lower one by one, and a z floats off. (Weirdness 4)
{
  const parts = []
  let x = 0
  const drops = [0, 6, 14, 24]
  ;['p', 'e', 'e', 'p'].forEach((ch, i) => {
    const t = text(sora, ch, { size: 120, x, y: drops[i] })
    parts.push(transform(solid(t.d), { rotate: i * 4, about: [x + t.width / 2, drops[i] - 30] }))
    x += t.width - 2
  })
  const less = text(sora, 'less', { size: 120, x: x + 2, y: 0 })
  const z = polyline([[x - 40, -118], [x - 12, -118], [x - 40, -88], [x - 12, -88]], 9)
  cells.push(union(...parts, solid(less.d), z))
}

cells.forEach((d, i) => {
  const b = bounds(d), p = 2
  write(out(`${i + 1}.svg`), svg({ w: b.w + p * 2, h: b.h + p * 2, title: `Peepless idea ${i + 1}`, body: `<path d="${d}" fill="#000" fill-rule="evenodd" transform="translate(${p - b.x} ${p - b.y})"/>` }))
})
execFileSync('node', [join(LW, 'scripts/render.mjs'), ...cells.map((_, i) => out(`${i + 1}.svg`)), '--sheet', out('round-4b.png'), '--mono', '--rows', 'Symbol,Symbol,Wordmark', '--cols', 'Weirdness 2,Weirdness 3,Weirdness 4', '--title', 'Peepless - round 4b - nine new ideas'], { stdio: 'inherit' })
