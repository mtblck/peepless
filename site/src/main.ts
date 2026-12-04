import '@fontsource/sora/latin-400.css'
import '@fontsource/sora/latin-600.css'
import '@fontsource/sora/latin-700.css'
import '@fontsource/inter/latin-400.css'
import '@fontsource/inter/latin-500.css'
import '@fontsource/inter/latin-600.css'
import '@fontsource/jetbrains-mono/latin-400.css'
import '@fontsource/jetbrains-mono/latin-500.css'
import './styles.css'
import { start, track } from 'peepless'
import { COUNTED } from './counted'
import { $, $$ } from './lib'

const root = document.documentElement

// The site counts itself with peepless, on mattblack.space only: daily totals, nothing about you.
start({ project: COUNTED.project, host: COUNTED.host, endpoint: COUNTED.endpoint, routes: COUNTED.routes })

// Theme: follows the system until chosen, then remembered on this device only.
$('#theme').addEventListener('click', () => {
  const dark = root.dataset.theme ? root.dataset.theme === 'dark' : matchMedia('(prefers-color-scheme: dark)').matches
  root.dataset.theme = dark ? 'light' : 'dark'
  try {
    localStorage.setItem('pl-theme', root.dataset.theme)
  } catch {}
  dispatchEvent(new Event('themechange'))
})

$('#menu').addEventListener('click', (e) => {
  const open = $('#nav').classList.toggle('open')
  ;(e.currentTarget as HTMLElement).setAttribute('aria-expanded', String(open))
})

// Copy buttons: data-copy holds the text, or data-copy-from names the element that does.
document.addEventListener('click', async (e) => {
  const b = (e.target as Element).closest<HTMLElement>('[data-copy],[data-copy-from]')
  if (!b) return
  const text = b.dataset.copy ?? $('#' + b.dataset.copyFrom).textContent!.trim()
  const label = (b.dataset.label ??= b.textContent ?? '')
  clearTimeout(Number(b.dataset.timer))
  try {
    await navigator.clipboard.writeText(text)
    b.textContent = 'Copied'
    if (b.dataset.event) track(b.dataset.event)
  } catch {
    b.textContent = 'Select and copy'
  }
  b.classList.add('done')
  b.dataset.timer = String(
    setTimeout(() => {
      b.textContent = label
      b.classList.remove('done')
    }, 1600),
  )
})

// Tabs, with arrow keys between them.
for (const list of $$('[role=tablist]')) {
  const tabs = $$<HTMLButtonElement>('[role=tab]', list)
  const select = (t: HTMLButtonElement) => {
    for (const x of tabs) {
      const on = x === t
      x.setAttribute('aria-selected', String(on))
      x.tabIndex = on ? 0 : -1
      $('#' + x.getAttribute('aria-controls')).hidden = !on
    }
  }
  tabs.forEach((t, i) => {
    t.tabIndex = t.getAttribute('aria-selected') === 'true' ? 0 : -1
    t.addEventListener('click', () => select(t))
    t.addEventListener('keydown', (e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
      if (!d) return
      const n = tabs[(i + d + tabs.length) % tabs.length]
      select(n)
      n.focus()
    })
  })
}

// The sticky header's height, so anchors land below it.
const header = $('header.top')
new ResizeObserver(() => root.style.setProperty('--headh', `${header.offsetHeight}px`)).observe(header)
addEventListener('scroll', () => header.classList.toggle('scrolled', scrollY > 4), { passive: true })

const pages: Record<string, () => Promise<unknown>> = {
  home: () => import('./home'),
  demo: () => import('./demo'),
  stats: () => import('./stats'),
}
pages[document.body.dataset.page!]?.()
