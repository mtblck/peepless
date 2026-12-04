import { $, esc, fmt } from './lib'

const rank = (c: string) =>
  c === 'pageview' ? 0 : c === 'visit' ? 1 : c === 'human' ? 2 : c.startsWith('from:') ? 3 : c.startsWith('via:') ? 4 : c.startsWith('country:') ? 5 : c.startsWith('page:') ? 6 : 7

/** A ledger table: one line per counter for the day, with the latest +1s marked. */
export function ledger(table: HTMLTableElement, counts: Record<string, number>, day: string) {
  const tb = $('tbody', table)
  const tf = $('tfoot', table)
  const fresh = new Map<string, number>()
  const render = () => {
    const keys = Object.keys(counts).sort((a, b) => rank(a) - rank(b) || a.localeCompare(b))
    tb.innerHTML =
      keys
        .map(
          (k, i) =>
            `<tr data-c="${esc(k)}"><td class="d">${i ? '〃' : esc(day)}</td><td class="k">${esc(k)}</td><td class="n">${fresh.has(k) ? `<span class="plus">+${fresh.get(k)}</span>` : ''}${fmt(counts[k])}</td></tr>`,
        )
        .join('') || `<tr><td class="d">${esc(day)}</td><td class="k muted">No lines yet</td><td class="n">0</td></tr>`
    const sum = keys.reduce((s, k) => s + counts[k], 0)
    tf.innerHTML = `<tr><td colspan="2">${keys.length} lines · 0 about anyone</td><td class="n">${fmt(sum)}</td></tr>`
  }
  const bump = (c: string) => {
    counts[c] = (counts[c] || 0) + 1
    fresh.set(c, (fresh.get(c) || 0) + 1)
    render()
    tb.querySelector(`tr[data-c="${CSS.escape(c)}"]`)?.classList.add('posted')
  }
  const clear = () => {
    fresh.clear()
    render()
  }
  render()
  return { render, bump, clear }
}
