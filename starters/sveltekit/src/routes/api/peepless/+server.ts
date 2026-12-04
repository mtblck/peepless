// peepless's counter as a SvelteKit endpoint: src/routes/api/peepless/+server.ts.
// The client's default endpoint is /api/peepless, so start() needs no endpoint option.
// Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY as private env vars (never PUBLIC_).
// Using Postgres directly instead? Swap the store for postgresStore (see the README).
import { env } from '$env/dynamic/private'
import { createHandler, supabaseStore } from 'peepless/server'

const handler = createHandler({
  projects: {
    'my-app': { origin: 'https://example.com', events: ['signed_up', 'exported'], routes: ['/', '/blog/*', '/app/*'] },
  },
  store: supabaseStore({ url: env.SUPABASE_URL!, key: env.SUPABASE_SERVICE_ROLE_KEY! }),
})

export const POST = ({ request }: { request: Request }) => handler(request)
export const OPTIONS = POST
