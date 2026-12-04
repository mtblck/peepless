// Peepless's portfolio covers: one scene, drawn twice (2400 × 800 and 1000 × 800).
//
// Verb: Peepless *counts* people without looking at them. Picture, front-on: a
// line of identical, faceless figures walking through a doorway, and on the
// wall beside it a tally of chalk marks in fives, the one accent. Nobody is
// known; everybody is counted.
//
//   LOGOWRIGHT=/path/to/logowright/skills/logo node draw.mjs
//   node $LOGOWRIGHT/scripts/portfolio.mjs ../brand.json
import { dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'

const LW = process.env.LOGOWRIGHT || '/home/claude/mtblck/logowright/skills/logo'
const { rect, circle, arcBand, limb, svg, write } = await import(join(LW, 'scripts/brand.mjs'))

const here = dirname(fileURLToPath(import.meta.url))
const C = { orange: '#C94A1A', cream: '#F6F1E7', ink: '#1A1411', pine: '#1F5A45', sand: '#E8DCC8', shade: '#D9CBB3' }
const ALT = 'Identical round figures with no faces walk in a line through a dark doorway, while on the wall beside it chalk tally marks in groups of five count them.'

const FLOOR = 640
// A figure: a round head and a pill body, standing on the floor, mid-stride (a slight lean).
const figure = (x, h = 1) => `<g transform="translate(${x} ${FLOOR}) rotate(3)"><path d="${circle(0, -214 * h, 36 * h)}${rect(-44 * h, -166 * h, 88 * h, 166 * h, 44 * h)}" fill="${C.orange}"/></g>`
// A tally group of `n` strokes (5 = four and the strike), `h` tall, left edge at x.
function tally(x, y, n, h = 112, w = 14, gap = 30) {
  const strokes = Math.min(n, 4)
  let d = ''
  for (let i = 0; i < strokes; i++) d += limb(x + i * gap, y, x + i * gap, y + h, w)
  if (n >= 5) d += limb(x - 16, y + h - 6, x + 3 * gap + 16, y + 6, w)
  return d
}

function scene(W, H, { figures, groups, partial, title, tallyAt = 120 }) {
  const cx = W / 2
  const parts = [`<rect width="${W}" height="${H}" fill="${C.cream}"/>`, `<rect y="${FLOOR}" width="${W}" height="${H - FLOOR}" fill="${C.sand}"/>`, `<rect y="${FLOOR}" width="${W}" height="8" fill="${C.shade}"/>`]
  // The doorway: a dark arched opening with an orange frame.
  const R = 120, top = 260
  const opening = `M${cx - R} ${FLOOR}V${top + R}A${R} ${R} 0 0 1 ${cx + R} ${top + R}V${FLOOR}Z`
  parts.push(`<path d="${opening}" fill="${C.ink}"/>`)
  parts.push(`<path d="${arcBand(cx, top + R, R + 24, 24, 180, 360)}${rect(cx - R - 24, top + R - 0.5, 24, FLOOR - top - R + 0.5)}${rect(cx + R, top + R - 0.5, 24, FLOOR - top - R + 0.5)}" fill="${C.orange}"/>`)
  // The one already going in: half of a figure inside the doorway, cut by the frame's inner edge.
  parts.push(`<clipPath id="door"><path d="${opening}"/></clipPath><g clip-path="url(#door)">${figure(cx + 40)}</g>`)
  // The queue, walking right toward the door.
  for (const x of figures) parts.push(figure(x))
  // The tally on the wall, in the accent.
  let d = '', x = cx + R + tallyAt
  for (let g = 0; g < groups; g++) { d += tally(x, 300, 5); x += 160 }
  if (partial) d += tally(x, 300, partial)
  parts.push(`<path d="${d}" fill="${C.pine}"/>`)
  return svg({ w: W, h: H, title, body: parts.join('') })
}

const wide = 2400, narrow = 1000
write(join(here, 'cover.svg'), scene(wide, 800, { figures: [wide / 2 - 690, wide / 2 - 540, wide / 2 - 390, wide / 2 - 240], groups: 3, partial: 2, title: ALT }))
write(join(here, 'cover-mobile.svg'), scene(narrow, 800, { figures: [narrow / 2 - 320, narrow / 2 - 200], groups: 1, partial: 2, tallyAt: 60, title: ALT }))
