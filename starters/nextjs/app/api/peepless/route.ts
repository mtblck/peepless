// peepless's counter as a Next.js route handler: app/api/peepless/route.ts.
// The client's default endpoint is /api/peepless, so start() needs no endpoint option.
// Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (server-only; never NEXT_PUBLIC_).
// On Vercel, visits are counted by country from the x-vercel-ip-country header.
import { createHandler, supabaseStore } from 'peepless/server'

const handler = createHandler({
  projects: {
    'my-app': { origin: 'https://example.com', events: ['signed_up', 'exported'], routes: ['/', '/blog/*', '/app/*'] },
  },
  store: supabaseStore({ url: process.env.SUPABASE_URL!, key: process.env.SUPABASE_SERVICE_ROLE_KEY! }),
})

export const POST = handler
export const OPTIONS = handler
