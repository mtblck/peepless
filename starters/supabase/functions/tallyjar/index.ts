// tallyjar's counter as a Supabase Edge Function.
//
//   supabase functions deploy tallyjar --no-verify-jwt
//
// --no-verify-jwt is needed because beacons carry no Supabase key; the handler checks
// the Origin instead. Then point the client at it:
//   start({ project: 'my-app', host: 'example.com',
//           endpoint: 'https://<project-ref>.supabase.co/functions/v1/tallyjar' })
// and add that URL to connect-src if the site has a Content-Security-Policy.
//
// Visits are counted by country only when the request carries a country header
// (Vercel, Cloudflare, CloudFront). Where it doesn't, they show as country:xx.
import { createHandler, supabaseStore } from 'npm:tallyjar@0/server'

const handler = createHandler({
  projects: {
    // Your site's name, the origin it's served from, and the events it may count.
    'my-app': { origin: 'https://example.com', events: ['signed_up', 'exported'], routes: ['/', '/blog/*', '/app/*'] },
  },
  store: supabaseStore({
    url: Deno.env.get('SUPABASE_URL')!,
    key: Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')!,
  }),
})

Deno.serve(handler)
