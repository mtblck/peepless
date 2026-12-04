// The demo form: build a beacon the way a visitor's browser would, POST it to the real
// handler, and show the request, the answer, the counters and what was forgotten.
import { track } from 'peepless'
import { PROJECT, send } from './handler'
import { ledger } from './ledger'
import { $, esc, today } from './lib'

const counts: Record<string, number> = {}
const book = ledger($<HTMLTableElement>('#demoLedger'), counts, today())
$('#demoDay').textContent = `Demo day, ${new Date().toISOString().slice(0, 10)}`
const v = (id: string) => $<HTMLInputElement>('#' + id).value

// The reasons the client sends nothing, as src/index.ts words them.
const NOT_SENT: Record<string, string> = { local: 'not the live site', auto: 'automated browser', opted: 'this device is opted out' }

async function sendDemo(e?: Event) {
  e?.preventDefault()
  const env = v('dEnv')
  const event = v('dEvent')
  const visit = $<HTMLInputElement>('#dVisit').checked && event === 'pageview'
  const b: Record<string, unknown> = { project: PROJECT, event }
  if (event === 'pageview') {
    if (visit) {
      b.visit = true
      if (v('dRef')) b.ref = v('dRef')
    }
    b.route = v('dRoute')
  }
  const wire = $('#wire')
  const rst = $('#rst')
  const rmsg = $('#rmsg')
  const why = NOT_SENT[env]
  if (why) {
    wire.textContent = `Nothing on the wire.\nThe client stopped before sending:\nreason: "${why}"`
    rst.textContent = '—'
    rst.classList.remove('bad')
    rmsg.textContent = 'No request, so no response.'
    $('#becomes').innerHTML = '<span class="muted">No lines.</span>'
    $('#forgot').innerHTML = '<span class="muted">Nothing was sent to forget.</span>'
    return
  }
  const country = v('dCountry')
  wire.textContent = `POST /api/peepless HTTP/1.1\nOrigin: ${v('dOrigin')}\nContent-Type: text/plain;charset=UTF-8\n${country ? `x-vercel-ip-country: ${country.toUpperCase()}\n` : ''}User-Agent: ${v('dUa')}\n\n${JSON.stringify(b)}`
  const r = await send(b, { origin: v('dOrigin'), country, ua: v('dUa'), address: '203.0.113.7' })
  rst.textContent = String(r.status)
  // The demo's beacon goes to a handler in this page; this counts that someone tried it, once a page load.
  if (e) track('sent_demo_beacon', 'demo')
  rst.classList.toggle('bad', r.status !== 204)
  rmsg.textContent =
    r.status === 204
      ? r.dropped === 'bot'
        ? 'No Content. Dropped quietly: the User-Agent names a bot.'
        : r.dropped
          ? 'No Content. Dropped quietly: over the rate limit of 60 a minute.'
          : 'No Content. Counted.'
      : JSON.stringify({ error: r.error })
  $('#becomes').innerHTML = r.counters.length ? r.counters.map((c) => `<span class="chip">${esc(c)} +1</span>`).join('') : '<span class="muted">No lines.</span>'
  const forgot = [b.ref as string | undefined, 'Origin', 'User-Agent', 'the address', country && 'country header', 'the body'].filter(Boolean) as string[]
  $('#forgot').innerHTML = forgot.map((x) => `<span class="chip x">${esc(x)}</span>`).join('')
  book.clear()
  r.counters.forEach((c) => book.bump(c))
}

$('#demoForm').addEventListener('submit', sendDemo)
$('#dEvent').addEventListener('change', () => {
  const pv = v('dEvent') === 'pageview'
  for (const id of ['dVisit', 'dRef', 'dRoute', 'dCountry']) $<HTMLInputElement>('#' + id).disabled = !pv
})
$('#demoReset').addEventListener('click', () => {
  for (const k in counts) delete counts[k]
  book.clear()
})
sendDemo()
