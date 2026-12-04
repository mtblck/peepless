// The site counts itself: the beacon endpoint, a Vercel function using the published package.
// mattblack.space proxies /tools/peepless/* here, and vercel.json rewrites
// /tools/peepless/api/peepless/ to this function.
// Set SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY (server-only) on the Vercel project.
import { createHandler, supabaseStore } from 'peepless/server'
import { COUNTED } from '../src/counted.ts'

let handler: ((req: Request) => Promise<Response>) | undefined

const counter = (req: Request) =>
  (handler ??= createHandler({
    projects: { [COUNTED.project]: { origin: COUNTED.origin, events: [...COUNTED.events], routes: [...COUNTED.routes] } },
    store: supabaseStore({ url: process.env.SUPABASE_URL ?? '', key: process.env.SUPABASE_SERVICE_ROLE_KEY ?? '' }),
  }))(req)

export const POST = counter
export const OPTIONS = counter
