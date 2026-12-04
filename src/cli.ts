/**
 * npx peepless report | doctor: the numbers in a terminal, and the three checks behind most
 * "nothing shows up" reports. Node only, built to dist/cli.js; nothing here reaches the browser
 * bundle or peepless/server.
 *
 * Reads SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY), the starters'
 * variables, from the environment or from .env.local / .env in the current folder.
 */
import { addDays, summarize, utcDay, type CountRow } from './internal/counters'
import { supabase } from './internal/supabase'

declare const process: {
  argv: string[]
  env: Record<string, string | undefined>
  exitCode?: number
  cwd(): string
}

const HELP = `peepless: privacy-first daily counts

  npx peepless report [--project my-app] [--days 30]
      The last 30 days (UTC) from your Supabase table, for one project or each.

  npx peepless doctor [--site https://example.com --project my-app] [--endpoint /api/peepless]
      Checks the table, the key, and (with --site) that the endpoint answers a test beacon.
      The test beacon names an event no project lists, so it counts nothing.

Reads SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or SUPABASE_SECRET_KEY) from the
environment, or from .env.local or .env here.`

type Flags = Record<string, string | undefined>

function parse(argv: string[]): { command: string | undefined; flags: Flags } {
  const flags: Flags = {}
  let command: string | undefined
  for (let i = 0; i < argv.length; i++) {
    const a = argv[i]
    if (a.startsWith('--')) {
      const eq = a.indexOf('=')
      const k = eq < 0 ? a.slice(2) : a.slice(2, eq)
      flags[k] = eq >= 0 ? a.slice(eq + 1) : argv[i + 1] && !argv[i + 1].startsWith('--') ? argv[++i] : ''
    } else command ??= a
  }
  return { command, flags }
}

/** KEY=value lines from .env.local and .env, for variables the environment doesn't already set. */
async function loadEnv(): Promise<string[]> {
  const { readFileSync } = (await import('node:fs' as string)) as { readFileSync(p: string, e: 'utf8'): string }
  const used: string[] = []
  for (const file of ['.env.local', '.env']) {
    let text: string
    try {
      text = readFileSync(`${process.cwd()}/${file}`, 'utf8')
    } catch {
      continue
    }
    used.push(file)
    for (const line of text.split(/\r?\n/)) {
      const m = /^\s*(?:export\s+)?([A-Z0-9_]+)\s*=\s*(.*?)\s*$/.exec(line)
      if (!m || process.env[m[1]] !== undefined) continue
      const quoted = /^(['"])(.*)\1$/.exec(m[2])
      // Unquoted values end at a " #" comment, as with dotenv.
      process.env[m[1]] = quoted ? quoted[2] : m[2].replace(/\s+#.*$/, '')
    }
  }
  return used
}

const env = () => ({ url: process.env.SUPABASE_URL || undefined, key: process.env.SUPABASE_SERVICE_ROLE_KEY || process.env.SUPABASE_SECRET_KEY || undefined })
const n = (x: number) => x.toLocaleString('en-US')
const SPARK = '▁▂▃▄▅▆▇█'
const spark = (xs: number[]) => {
  const max = Math.max(...xs, 1)
  return xs.map((x) => (x ? SPARK[Math.min(7, Math.floor((x / max) * 7.999))] : ' ')).join('')
}
const top = (m: Record<string, number>, k = 6) => {
  const e = Object.entries(m)
  if (!e.length) return '(none)'
  return e.slice(0, k).map(([name, c]) => `${name} ${n(c)}`).join(' · ') + (e.length > k ? ` · ${e.length - k} more` : '')
}

async function report(flags: Flags): Promise<number> {
  const { url, key } = env()
  if (!url || !key) {
    console.error('peepless: set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (or run `npx peepless doctor`).')
    return 1
  }
  const days = Number(flags.days ?? 30)
  if (!Number.isInteger(days) || days < 1 || days > 366) {
    console.error('peepless: --days is a whole number from 1 to 366.')
    return 1
  }
  const until = utcDay()
  const since = addDays(until, 1 - days)
  let rows: (CountRow & { project: string })[]
  try {
    rows = await supabase({ url, key }).rows(since, until, flags.project || undefined)
  } catch (e) {
    console.error(`peepless: could not read the counts. ${e instanceof Error ? e.message : e}\nRun \`npx peepless doctor\` to see why.`)
    return 1
  }
  const projects = [...new Set(rows.map((r) => r.project))].sort()
  if (!projects.length) {
    console.log(`No counts from ${since} to ${until}${flags.project ? ` for ${flags.project}` : ''}. Run \`npx peepless doctor\` if you expected some.`)
    return 0
  }
  for (const project of projects) {
    const s = summarize(
      rows.filter((r) => r.project === project),
      { since, until },
    )
    const share = s.visits ? ` (${Math.round((s.humans / s.visits) * 100)}% of visits)` : ''
    console.log(
      [
        `\n${project}, ${since} to ${until} (UTC)\n`,
        `  Visits      ${n(s.visits).padStart(8)}  ${spark(s.days.map((d) => d.visits))}`,
        `  People      ${n(s.humans).padStart(8)}${share}`,
        `  Page views  ${n(s.pageviews).padStart(8)}`,
        '',
        `  Sources     ${top(s.sources)}`,
        ...(Object.keys(s.campaigns).length ? [`  Campaigns   ${top(s.campaigns)}`] : []),
        `  Countries   ${top(s.countries)}`,
        `  Pages       ${top(s.pages)}`,
        `  Events      ${top(s.events)}`,
      ].join('\n'),
    )
  }
  return 0
}

async function doctor(flags: Flags, envFiles: string[]): Promise<number> {
  let failed = 0
  const ok = (msg: string) => console.log(`  ✓ ${msg}`)
  const bad = (msg: string) => (failed++, console.log(`  ✗ ${msg}`))
  const skip = (msg: string) => console.log(`  - ${msg}`)
  console.log('peepless doctor\n')

  const { url, key } = env()
  const from = envFiles.length ? ` (read ${envFiles.join(' and ')})` : ''
  if (url && key) ok(`SUPABASE_URL and the key are set${from}`)
  else bad(`set ${[!url && 'SUPABASE_URL', !key && 'SUPABASE_SERVICE_ROLE_KEY'].filter(Boolean).join(' and ')}${from}`)

  if (url && key) {
    const db = supabase({ url, key })
    try {
      const day = utcDay()
      const read = await db.call('peepless_counts', { p_since: day, p_until: day }, '?limit=1')
      const text = await read.text()
      if (read.ok) ok('the key works and peepless_counts answers')
      else if (read.status === 401 || read.status === 403) bad(`Supabase refused the key (${read.status}). Use the service-role or a secret key, not the anon key.`)
      else if (/PGRST202|Could not find the function/.test(text)) bad('peepless_counts is missing: run starters/supabase/schema.sql in the SQL editor.')
      else bad(`peepless_counts answered ${read.status}: ${text.slice(0, 160)}`)
      if (read.ok) {
        // Adds to no counter: proves the write function is there without counting anything.
        const write = await db.call('peepless_add', { p_project: 'peepless-doctor', p_counters: [], p_day: day })
        if (write.ok) ok('peepless_add is there and the key may call it')
        else bad(`peepless_add answered ${write.status}: ${(await write.text()).slice(0, 160)}. Re-run starters/supabase/schema.sql.`)
      }
    } catch (e) {
      bad(`could not reach ${url}: ${e instanceof Error ? e.message : e}`)
    }
  } else skip('the table and key checks need those variables')

  if (flags.site && flags.project) {
    let site: URL
    try {
      site = new URL(flags.site)
    } catch {
      bad(`--site ${flags.site} is not a URL like https://example.com`)
      return failed ? 1 : 0
    }
    const endpoint = new URL(flags.endpoint || '/api/peepless', site).href
    try {
      // An event no project lists: a working endpoint refuses it with 400 and counts nothing.
      const res = await fetch(endpoint, {
        method: 'POST',
        headers: { origin: site.origin, 'content-type': 'text/plain;charset=UTF-8' },
        body: JSON.stringify({ project: flags.project, event: 'peepless_doctor' }),
      })
      const said = res.status === 400 ? await res.text() : ''
      // peepless's handler and Matt's dashboard both answer an unlisted event with 400 and "no event by that name".
      if (res.status === 400 && /no event by that name/i.test(said)) ok(`${endpoint} answers, knows ${flags.project} and takes beacons from ${site.origin}`)
      else if (res.status === 400) bad(`${endpoint} answered 400 but not as peepless does (${said.slice(0, 120)}): is something else at that path?`)
      else if (res.status === 404) bad(`${endpoint} answered 404: no project "${flags.project}" in its projects, or no endpoint at that path${flags.endpoint ? '' : ' (pass --endpoint if it isn\'t /api/peepless)'}.`)
      else if (res.status === 403) bad(`${endpoint} refused ${site.origin}: add it to the project's origin.`)
      else if (res.status === 405) bad(`${endpoint} doesn't take POST: something else answers at that path.`)
      else if (res.status === 204) ok(`${endpoint} answers (it counted a "peepless_doctor" event, so that name is in your events)`)
      else bad(`${endpoint} answered ${res.status}.`)
    } catch (e) {
      bad(`could not reach ${endpoint}: ${e instanceof Error ? e.message : e}`)
    }
  } else skip('add --site https://your.site --project my-app to send a test beacon')

  console.log(failed ? `\n${failed} problem${failed > 1 ? 's' : ''} found.` : '\nAll good.')
  return failed ? 1 : 0
}

async function main(): Promise<number> {
  const { command, flags } = parse(process.argv.slice(2))
  const envFiles = await loadEnv()
  if (command === 'report') return report(flags)
  if (command === 'doctor') return doctor(flags, envFiles)
  console.log(HELP)
  return command && command !== 'help' ? 1 : 0
}

main().then((code) => (process.exitCode = code))
