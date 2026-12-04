// peepless on Cloudflare Workers, counting into D1. Serves:
//   POST /api/peepless        the beacon (the client's default endpoint)
//   GET  /api/peepless/stats  the numbers, with Authorization: Bearer <PEEPLESS_STATS_TOKEN>
// and hands every other request to your site's static assets.
//
// Setup (see wrangler.jsonc next to this file):
//   npx wrangler d1 create peepless                  # put the id in wrangler.jsonc
//   npx wrangler d1 migrations apply peepless --remote
//   npx wrangler secret put PEEPLESS_STATS_TOKEN     # optional: a long random value
//   npx wrangler deploy
//
// Countries come from Cloudflare's cf-ipcountry header. The rate limit is per Worker instance.
import { createHandler, createStatsHandler, d1Store } from 'peepless/server'

interface Env {
  DB: D1Database
  ASSETS: Fetcher
  PEEPLESS_STATS_TOKEN?: string
}

const projects = {
  // Your site's name, the origin it's served from, and what it may count.
  'my-app': { origin: 'https://example.com', events: ['signed_up', 'exported'], routes: ['/', '/blog/*', '/app/*'] },
}

let counter: ((req: Request) => Promise<Response>) | undefined

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    const { pathname } = new URL(req.url)
    const store = d1Store(env.DB)
    // Made once per instance, so its rate limit sees more than one request.
    if (pathname === '/api/peepless') return (counter ??= createHandler({ projects, store }))(req)
    if (pathname === '/api/peepless/stats') return createStatsHandler({ store, token: env.PEEPLESS_STATS_TOKEN })(req)
    return env.ASSETS.fetch(req)
  },
} satisfies ExportedHandler<Env>
