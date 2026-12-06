# peepless

Privacy-first analytics for small apps, on npm as `peepless`. Public repo, MIT.
Matt's apps count through it into the dashboard (mtblck/dashboard, docs/events.md, ADR 0033);
anyone else uses `peepless/server` and a starter. README is the front door; `llms.txt` is the
recipe AI coding tools follow, so keep the two in step with the code.

## Commands

`npm test` · `npm run check` (typecheck, test, build, size budget, Node smoke test, pack) ·
use npm 11 (`npx npm@11 install`): npm 10 crashes resolving jsdom's optional peers.
The site is in `site/`, its own package and Vercel project (see site/README.md): `cd site && npm run build && npm run verify`.

## Load-bearing decisions

- **Daily totals only.** Nothing about one person is ever stored or sent: no cookie, id, IP, URL,
  path, user agent or time. The client sends the project, the event, and on a visit the referrer's
  hostname and the matched route *pattern*; the server turns those into counter names and forgets
  them. Any new field needs the README's privacy text checked first.
- **Real people only.** The client sends nothing off the live host, under `navigator.webdriver`, while
  prerendered or on an opted-out device; the server drops named bots by User-Agent (only a positive
  match: a missing UA may be a proxy's doing). `human` is an engaged visit.
- **Country from the host's header only** (`countryOf`): never an IP lookup, only on a visit.
- **Client stays tiny and dependency-free:** `npm run size` holds `dist/peepless.js` under 2 KB gzipped.
- **Server is web-standard Request → Response** with no Node-only APIs, so one handler runs on
  Next.js, Vercel, Netlify, Cloudflare, Deno and Supabase Edge Functions.
- **Wire format is shared with mtblck/dashboard's `/boards/api/events`.** Don't change the beacon body
  without changing that endpoint too. Matt's apps pass `endpoint: '/_mb/events'` and `ignoreParam: 'mb-ignore'`.
- **Contracts are checked, not just written:** `openapi.yaml` is the beacon's contract and `src/openapi.test.ts`
  replays its examples; `docs/counters.md` is the counter-name contract; `scripts/exports.txt` lists every public
  name (`npm run exports -- --update` after a deliberate change). Shared code lives in `src/internal/`, outside `exports`.
- **Releases:** bump `version` in a PR; merging publishes via `release.yml` (npm trusted publishing, provenance) and makes the GitHub release from the CHANGELOG.
  Its build job installs with scripts off and has no token; the publish job installs nothing and uploads that tarball.

Commit as `mtblck <105079242+mtblck@users.noreply.github.com>`. Open PRs as drafts.
