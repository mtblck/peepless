// peepless's stats as a Next.js route handler: app/api/peepless/stats/route.ts.
//   GET /api/peepless/stats?project=my-app            the last 30 days
//   GET /api/peepless/stats?project=my-app&since=2026-11-01&until=2026-11-30
// with the header `Authorization: Bearer <PEEPLESS_STATS_TOKEN>`. Answers a Summary as JSON.
// Set PEEPLESS_STATS_TOKEN to a long random secret (`openssl rand -hex 32`), server-only.
// Until it is set, this answers 503. Call it from a server, never from browser code.
import { createStatsHandler, supabaseStore } from 'peepless/server'

const handler = createStatsHandler({
  store: supabaseStore({ url: process.env.SUPABASE_URL!, key: process.env.SUPABASE_SERVICE_ROLE_KEY! }),
  token: process.env.PEEPLESS_STATS_TOKEN,
})

export const GET = handler
// Counts change all day: never cache this route.
export const dynamic = 'force-dynamic'
