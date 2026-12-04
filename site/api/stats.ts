// The site's own numbers, public: the last 30 UTC days as a Summary, built with readCounts
// and summarize. No token, because it only ever answers this one project's totals, and a
// country seen on fewer than MIN_COUNTRY visits in the 30 days is folded into "others", so a
// small total can't point at one person. Cached for 10 minutes at the edge.
import { readCounts, summarize, supabaseStore } from 'peepless/server'
import { COUNTED } from '../src/counted.ts'

const MIN_COUNTRY = 10
const DAY = 86_400_000

const json = (body: unknown, status: number, cache: string) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json', 'Cache-Control': cache } })

export async function GET(): Promise<Response> {
  const url = process.env.SUPABASE_URL
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY
  if (!url || !key) return json({ error: 'not counting yet' }, 503, 'no-store')
  const until = new Date().toISOString().slice(0, 10)
  const since = new Date(Date.now() - 29 * DAY).toISOString().slice(0, 10)
  try {
    const rows = await readCounts(supabaseStore({ url, key }), { project: COUNTED.project, since, until })
    const s = summarize(rows, { since, until })
    const countries: Record<string, number> = {}
    let others = 0
    for (const [cc, n] of Object.entries(s.countries)) {
      if (n >= MIN_COUNTRY && cc !== 'xx') countries[cc] = n
      else others += n
    }
    if (others) countries.others = others
    return json({ ...s, countries, since, until }, 200, 'public, s-maxage=600, stale-while-revalidate=3600')
  } catch (e) {
    console.error('[peepless-site]', e instanceof Error ? e.message : e)
    return json({ error: 'could not read' }, 500, 'no-store')
  }
}
