// peepless's stats as a SvelteKit endpoint: src/routes/api/peepless/stats/+server.ts.
//   GET /api/peepless/stats?project=my-app   with   Authorization: Bearer <PEEPLESS_STATS_TOKEN>
// Set PEEPLESS_STATS_TOKEN to a long random secret (`openssl rand -hex 32`), private.
// Until it is set, this answers 503. Call it from a server, never from browser code.
import { env } from '$env/dynamic/private'
import { createStatsHandler, supabaseStore } from 'peepless/server'

const handler = createStatsHandler({
  store: supabaseStore({ url: env.SUPABASE_URL!, key: env.SUPABASE_SERVICE_ROLE_KEY! }),
  token: env.PEEPLESS_STATS_TOKEN,
})

export const GET = ({ request }: { request: Request }) => handler(request)
