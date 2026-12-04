// The home page's desk: a beacon arrives as a slip, the real handler posts it to today's
// page of peepless.counts, and the slip is shredded.
import { send, ORIGIN, PROJECT, type Visitor } from './handler'
import { ledger } from './ledger'
import { $, $$, esc, reduce, today, wait } from './lib'

const counts: Record<string, number> = { pageview: 412, visit: 168, human: 121, 'from:direct': 40, 'from:hn': 38, 'from:search': 61, 'country:de': 21, 'country:us': 52, 'page:/': 160, 'page:/setup/': 98, copied_install: 29 }
const book = ledger($<HTMLTableElement>('#homeLedger'), counts, today())

const firefox: Visitor = { origin: ORIGIN, country: 'de', ua: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 14.6) Firefox/133.0', address: '203.0.113.7' }
const SLIPS: { b: Record<string, unknown>; v: Visitor }[] = [
  { b: { project: PROJECT, event: 'pageview', visit: true, ref: 'news.ycombinator.com', route: '/setup/' }, v: firefox },
  { b: { project: PROJECT, event: 'human' }, v: firefox },
  { b: { project: PROJECT, event: 'pageview', route: '/reference/' }, v: firefox },
  { b: { project: PROJECT, event: 'copied_install' }, v: firefox },
  { b: { project: PROJECT, event: 'pageview', visit: true, route: '/' }, v: { origin: ORIGIN, country: 'us', ua: 'Slackbot-LinkExpanding 1.0 (+https://api.slack.com/robots)', address: '198.51.100.24' } },
  { b: { project: PROJECT, event: 'pageview', visit: true, ref: 'chatgpt.com', route: '/' }, v: { origin: ORIGIN, country: 'jp', ua: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_1) Safari/604.1', address: '192.0.2.55' } },
]
/** Which line of the slip a counter came from. */
const source = (c: string) => (c === 'visit' ? 'visit' : c.startsWith('from:') ? 'ref' : c.startsWith('country:') ? 'country' : c.startsWith('page:') ? 'route' : 'event')

let slipNo = 1203
let next = 0
let busy = false
const slip = $('#slip')
const status = $('#status')
const button = $<HTMLButtonElement>('#postBtn')

function slipHTML({ b, v }: (typeof SLIPS)[number]) {
  const keys = Object.keys(b)
  const lines = keys.map((k, i) => `<span class="ln" data-k="${k}">  "${k}": ${esc(JSON.stringify(b[k]))}${i < keys.length - 1 ? ',' : ''}</span>`).join('')
  return `<div class="sh"><span>Slip No. ${++slipNo}</span><span>POST · text/plain</span></div><span class="ln">{</span>${lines}<span class="ln">}</span>
 <div class="hdr"><span class="ln" data-k="origin">Origin: ${esc(v.origin)}</span><span class="ln" data-k="country">x-vercel-ip-country: ${esc((v.country || '').toUpperCase())}</span><span class="ln" data-k="ua">User-Agent: ${esc(v.ua)}</span><span class="ln" data-k="addr">Address: ${esc(v.address)}</span></div>`
}

async function shred(el: HTMLElement) {
  const tray = el.parentElement!
  const N = 8
  const box = document.createElement('div')
  box.className = 'strip-c'
  box.style.cssText = `top:${el.offsetTop}px;left:${el.offsetLeft}px;width:${el.offsetWidth}px;height:${el.offsetHeight}px`
  for (let i = 0; i < N; i++) {
    const s = el.cloneNode(true) as HTMLElement
    s.removeAttribute('id')
    s.classList.remove('enter')
    s.style.cssText = `position:absolute;inset:0;margin:0;clip-path:inset(0 ${100 - ((i + 1) * 100) / N}% 0 ${(i * 100) / N}%)`
    box.appendChild(s)
    if (!reduce)
      s.animate(
        [
          { transform: 'none', opacity: 1 },
          { transform: `translate(${(i - N / 2) * 3}px,6px)`, opacity: 1, offset: 0.25 },
          { transform: `translate(${(i - N / 2) * 6}px,${90 + (i % 3) * 30}px) rotate(${(i % 2 ? 1 : -1) * (4 + i)}deg)`, opacity: 0 },
        ],
        { duration: 1100, delay: i * 45, easing: 'cubic-bezier(.5,0,.75,.3)', fill: 'forwards' },
      )
  }
  el.style.visibility = 'hidden'
  tray.appendChild(box)
  if (reduce) box.animate([{ opacity: 1 }, { opacity: 0 }], { duration: 300, fill: 'forwards' })
  await wait(1500)
  box.remove()
}

async function post() {
  if (busy) return
  busy = true
  button.disabled = true
  const p = SLIPS[next++ % SLIPS.length]
  slip.style.visibility = ''
  slip.innerHTML = slipHTML(p)
  slip.classList.remove('enter')
  void slip.offsetWidth
  slip.classList.add('enter')
  status.innerHTML = 'A slip arrives. Reading it…'
  book.clear()
  await wait(800)
  const r = await send(p.b, p.v)
  const mark = (k: string) => slip.querySelector(`[data-k="${k}"]`)?.classList.add('hit')
  mark('origin')
  await wait(350)
  if (r.dropped) {
    mark('ua')
    status.innerHTML = r.dropped === 'bot' ? '<b>Dropped.</b> The User-Agent names a bot, so nothing is posted. The reply is still 204.' : '<b>Dropped.</b> Over the rate limit, so nothing is posted. The reply is still 204.'
    await wait(900)
  }
  for (const c of r.counters) {
    mark(source(c))
    book.bump(c)
    status.innerHTML = `Posted <b>${esc(c)} +1</b>`
    await wait(560)
  }
  const st = document.createElement('span')
  st.className = 'stamp in'
  st.textContent = `${r.dropped ? 'Dropped' : 'Posted'} · ${r.status}`
  slip.appendChild(st)
  await wait(650)
  $$('.ln[data-k]', slip).forEach((l) => {
    if (['ref', 'route', 'origin', 'ua', 'addr', 'country', 'visit'].includes(l.dataset.k!)) l.classList.add('gone')
  })
  const forgot = [p.b.ref as string | undefined, p.v.address, 'the User-Agent', 'the Origin'].filter(Boolean)
  status.innerHTML = r.dropped
    ? 'Shredded. Not one line was written for it.'
    : `<b>${r.counters.length} line${r.counters.length > 1 ? 's' : ''} posted.</b> Shredded: ${forgot.map(esc).join(', ')}.`
  await wait(500)
  await shred(slip)
  busy = false
  button.disabled = false
}

button.addEventListener('click', post)
slip.innerHTML = slipHTML(SLIPS[0])
slipNo--
setTimeout(post, 900)
