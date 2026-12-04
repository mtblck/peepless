// Peepless, round 4a: six refinements of "the p's bowl is a closed eye".
// Matt on round 3: the idea is right but neither the p nor the eye is; the lid
// with lashes turns into a bow tie at small sizes. So: fewer parts, and the eye
// made from the bowl itself (a lid coming down, or the bowl split into two lids)
// rather than a symbol placed inside it.
//
//   LOGOWRIGHT=/path/to/logowright/skills/logo node draw.mjs
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { execFileSync } from 'node:child_process'

const LW = process.env.LOGOWRIGHT || '/home/claude/mtblck/logowright/skills/logo'
const { loadFont, text, svg, write, rect, circle, arcBand, limb } = await import(join(LW, 'scripts/brand.mjs'))
const { union, subtract, intersect, bounds, solid, transform, C } = await import(join(LW, 'scripts/geometry.mjs'))

const here = dirname(fileURLToPath(import.meta.url))
const out = (f) => join(here, f)

// A monoline p on the 256 grid: one stroke weight S for stem and bowl.
const S = 32, cx = 116, cy = 112, Ro = 76, Ri = Ro - S
const stem = rect(40, 36, S, 200, 0)
const ringP = union(stem, subtract(circle(cx, cy, Ro), circle(cx, cy, Ri)))
const solidP = union(stem, circle(cx, cy, Ro))

// The lid line: the lower arc of a circle centred above the bowl, so it sags like ‿.
const lidC = C(cx, cy - 200, 226) // a flat sag: bottom at cy + 26, meets the walls near cy + 13
const slit = (w) => subtract(intersect(circle(cx, cy, Ro + 2), arcBand(lidC.cx, lidC.cy, lidC.r + w / 2, w, 0, 180)), rect(0, 0, 72, 256))

const cells = []

// 1 · Heavy lid: a monoline p whose counter fills from the top down to a sagging
//     edge, leaving a thin crescent of white: an eye just closing.
cells.push(union(ringP, intersect(circle(cx, cy, Ri), lidC.d)))

// 2 · Shut: the same, with the lid all the way down; only a slit of white is left.
{
  const lid = intersect(circle(cx, cy, Ri), C(cx, cy - 40, 80).d)
  cells.push(union(ringP, lid))
}

// 3 · Two lids: a solid p bowl split wall to wall by one sagging slit.
cells.push(subtract(solidP, slit(14)))

// 4 · Two lids and lashes: 3, with three short notches cut down from the slit.
{
  const notches = [81, 90, 99].map((a) => {
    const r = (a * Math.PI) / 180
    return limb(lidC.cx + (lidC.r + 2) * Math.cos(r), lidC.cy + (lidC.r + 2) * Math.sin(r), lidC.cx + (lidC.r + 22) * Math.cos(r), lidC.cy + (lidC.r + 22) * Math.sin(r), 12)
  })
  cells.push(subtract(solidP, slit(14), ...notches))
}

// 5 · Line art: a monoline p whose bowl is the eye. Its lower arc is the shut
//     lid, so the lashes grow outward from the bowl, never inside the counter.
const outerLashes = [68, 90, 112].map((a) => {
  const r = (a * Math.PI) / 180
  return limb(cx + (Ro - 8) * Math.cos(r), cy + (Ro - 8) * Math.sin(r), cx + (Ro + 26) * Math.cos(r), cy + (Ro + 22) * Math.sin(r), 16)
})
cells.push(union(ringP, ...outerLashes))

// 6 · The same with the counter filled: a solid lid, lashes outside.
cells.push(union(solidP, ...outerLashes))

cells.forEach((d, i) => {
  const b = bounds(d), p = 2
  write(out(`${i + 1}.svg`), svg({ w: b.w + p * 2, h: b.h + p * 2, title: `Peepless refinement ${i + 1}`, body: `<path d="${d}" fill="#000" fill-rule="evenodd" transform="translate(${p - b.x} ${p - b.y})"/>` }))
})
execFileSync('node', [join(LW, 'scripts/render.mjs'), ...cells.map((_, i) => out(`${i + 1}.svg`)), '--sheet', out('round-4a.png'), '--mono', '--title', 'Peepless - round 4a - the p as a closed eye, refined'], { stdio: 'inherit' })
