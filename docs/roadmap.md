---
order: 10
---

# Roadmap to 1.0

Peepless 0.1 works: Matt's apps count through it, and anyone can install it with a starter.
What it lacks before it can be called 1.0 is a promise. 1.0 means the names people import,
the beacon the browser sends and the rows in their database stop changing under them.

This is the list of what has to exist before that promise is worth making, in the order to build it.

## Where 0.1.1 stands

| Part | Today |
| --- | --- |
| Client (`peepless`) | `start`, `track`, the drop-in `dist/peepless.js`. About 1.4 KB of a 2 KB budget. |
| Server (`peepless/server`) | `createHandler`, `supabaseStore`, `memoryStore`, the bot filter, sources, countries. |
| Storage | One Supabase table through `peepless_add`. `peepless_counts` exists in SQL but nothing in the package calls it. |
| Starters | Next.js route and Supabase Edge Function. |
| Docs | README, `llms.txt`, CHANGELOG. No site yet. |

The gaps, found by reading the code:

1. **The public surface is accidental.** `peepless` exports `routeOf`, `blocked`, `readIgnoreParam`,
   `ignored` and two `DEFAULT_*` constants; `peepless/server` exports `checkProjects`, `EVENT` and
   `utcDay`. Most of these are exported because a test or the other entry needed them, and none is documented.
   Whatever is exported on the day 1.0 ships is covered by semver for good.
2. **You can write counts but not read them.** Reading is a SQL query in the README. There is no
   JavaScript way to get the numbers back out, so nobody can build a stats page without hand-writing SQL.
3. **"Runs anywhere" is true of the handler and not of the storage.** The handler is web-standard, but
   the only real store is Supabase, and only Node is smoke-tested.
4. **The contracts are implied.** The beacon body, the counter names and the table are what actually
   outlive a release (the dashboard and people's databases depend on them), and they are described
   only in comments.
5. **Small client gaps:** one `host` only (the server takes several origins); no way to opt out from
   code, only by query parameter; no way to see it working before deploying; `track` before `start`
   is dropped silently; only `pushState` and `popstate` count as navigation.
6. **Small server gaps:** the rate limit lives in one instance's memory, so on serverless it is
   per instance; the address comes from the first `x-forwarded-for` entry, which a client can forge
   on hosts that don't overwrite it; the bot list can't be extended; days are UTC only.

## The API at 1.0

Three tiers, each with a different promise.

### Public: covered by semver

**`peepless`** (browser)

```ts
start(options: PeeplessOptions): Peepless
track(event: string, key?: string): void
optOut(): void            // new: what ?peepless-ignore does, from code
optIn(): void             // new
isOptedOut(): boolean     // new: replaces `ignored`

interface PeeplessOptions {
  project: string
  host: string | readonly string[]   // changed: several live hosts, like the server's origins
  endpoint?: string
  routes?: readonly string[]
  ignoreParam?: string
  engagedAfterMs?: number
  debug?: boolean                    // new: log what would be sent, send nothing
  respectGPC?: boolean               // new, default false: send nothing when Global Privacy Control is on
}

interface Peepless<E extends string = string> {
  track(event: E, key?: string): void
  readonly counting: boolean         // new
  readonly reason: string | null     // new: why not, replaces `blocked`
}
```

- `start<E>()` takes the event names as a type parameter, so `track('exportd')` is a compile error.
  It is types only and costs no bytes.
- `optOut` and `optIn` let a privacy page offer a real toggle. `window.peepless` gains the same three functions.
- `debug` answers "is it working?" on localhost, where nothing is sent by design. Today the only
  test is to deploy and watch the network tab.
- `respectGPC` is off by default. Peepless stores nothing about a person, so there is nothing for
  Global Privacy Control to forbid, and honouring it would undercount. The README says so, and the
  option is there for anyone who wants it anyway.
- Leaving the public surface in 0.2: `routeOf`, `blocked`, `readIgnoreParam`, `ignored`,
  `DEFAULT_ENDPOINT`, `DEFAULT_IGNORE_PARAM`.

**`peepless/server`**

```ts
createHandler(options: HandlerOptions): (req: Request) => Promise<Response>
createStatsHandler(options: { store: ReadableStore; token: string }): (req: Request) => Promise<Response>        // new
readCounts(store: ReadableStore, query: { project: string; since: string; until: string }): Promise<CountRow[]>   // new
summarize(rows: readonly CountRow[]): Summary                                                                    // new

supabaseStore(opts)     // gains read
memoryStore()           // gains read
postgresStore(query)    // new: any Postgres, given a function that runs SQL

interface Store { add(project: string, counters: readonly string[], day: string): Promise<void> }
interface ReadableStore extends Store { read(project: string, since: string, until: string): Promise<CountRow[]> }
interface CountRow { day: string; counter: string; count: number }

interface Summary {
  pageviews: number; visits: number; humans: number
  sources: Record<string, number>     // from:*
  campaigns: Record<string, number>   // via:*
  countries: Record<string, number>   // country:*
  pages: Record<string, number>       // page:*
  events: Record<string, number>
  days: { day: string; pageviews: number; visits: number; humans: number }[]
}

interface ProjectConfig {
  origin: string | readonly string[]
  events?: readonly string[]
  routes?: readonly string[]
  campaigns?: readonly string[]               // new: the ?ref= tags this project may count
}

interface HandlerOptions {
  projects: Record<string, ProjectConfig>
  store: Store
  perMinute?: number
  country?: (req: Request) => string | null | undefined
  sources?: readonly Source[]
  address?: (req: Request) => string | null   // new: which header to trust for the rate limit
  isBot?: (ua: string | null) => boolean      // new: replace or wrap the built-in filter
}
```

- `readCounts` and `summarize` are the missing half. `summarize` is the one place that knows how to
  turn counter names back into a report, so a stats page is a few lines and nobody parses `from:` by hand.
- `createStatsHandler` is the read side over HTTP: `GET` with a bearer token returns a `Summary` as
  JSON. A stats page, the site and mtblck/dashboard can all read numbers the same way, without each
  holding database credentials. It is a second endpoint with its own secret, never the public beacon one.
- `campaigns` fixes visits that arrive with no referrer (a newsletter, a link in an app) and count
  as `direct` today. The client sends the value of `?ref=` on a visit, the server counts
  `via:<tag>` when the tag is listed and `via:other` when it isn't, and the raw value is never stored.
- `SOURCES`, `isBot`, `countryOf` and `sourceOf` stay public: they are what you compose a custom
  `sources`, `isBot` or `country` from.
- Leaving in 0.2: `checkProjects`, `EVENT`, `utcDay`.

**`peepless/testing`** (new, small): `testStore(makeStore)` runs the store contract (adds are
atomic, a repeated counter in one call counts once, reads return what was added) against any store.
The built-in stores pass it in CI, and someone writing a store for another database gets the same check.

**The drop-in script:** the `data-*` attributes and `window.peepless`.

### Contracts: versioned, and they change more slowly than code

These live in people's databases and in mtblck/dashboard, so they get their own documents and a stricter rule.

- **HTTP API** (`openapi.yaml`, OpenAPI 3.1): the source of truth for everything that crosses the
  network. It describes the beacon endpoint (the POST body `{ project, event, visit?, ref?, route?, via? }`,
  sent as plain text, and every status code) and the stats endpoint (its query, its bearer token and
  the `Summary` schema). The file ships in the package, the site renders its reference pages from it,
  and a test in `npm run check` replays its examples against `createHandler` and `createStatsHandler`,
  so the spec can't drift from the code. After 1.0 the rule is: fields are only ever added, a server
  ignores fields it doesn't know, and a client never requires a new server.
- **Counter names** (`docs/counters.md`): the grammar (`pageview`, `visit`, `human`, `from:<key>`,
  `via:<tag>`, `country:<cc>`, `page:<pattern>`, and events matching `[a-z][a-z0-9_]{0,39}`). After 1.0
  a name, once written to someone's table, is never renamed or given a new meaning. Days are UTC, and stay UTC.
- **SQL schema:** `peepless.counts`, `peepless_add`, `peepless_counts`. Changes ship as numbered,
  re-runnable migrations next to `schema.sql`, never as an edit that breaks an existing table.
- **`llms.txt`:** assistants follow it literally, so its steps are part of the interface.

### Internal: no promise

Shared code moves to `src/internal/` and is not in the `exports` map, so it can't be imported from outside:

- `wire.ts`: the beacon type and its limits, used by the client and the handler.
- `counters.ts`: builds counter names (handler) and parses them (`summarize`), in one place.
- `routes.ts`: pattern matching and validation.
- `guards.ts`: the reasons nothing is sent, and the opt-out storage.

Tests import these directly, which removes the reason most of today's stray exports exist.
`npm run check` gains an export snapshot: a committed list of every public name, so adding or
removing one shows up in the diff of a PR instead of by accident.

## Milestones

Each is one minor release. The 0.x releases may break things: getting the package right comes first,
and the three apps already counting through peepless are updated alongside each release. Every
breaking change gets a line in the CHANGELOG saying what to change. 1.0 is where breaking stops.

### 0.2: Decide the surface

- Split `src/internal/` and add the export snapshot to `npm run check`.
- Remove the stray exports.
- Client: `host` as a list, `optOut` / `optIn` / `isOptedOut`, `debug`, `counting` and `reason`, typed events.
- Client: decide what a navigation is and test it (`replaceState`, hash routers, a page restored from the back/forward cache).
- Client: `track` before `start` is queued and sent once `start` runs, so import order stops mattering.
- Write `openapi.yaml` for the beacon endpoint, with the test that replays its examples, and `docs/counters.md`.
- Check mtblck/dashboard's `/boards/api/events` against `openapi.yaml`, and change whichever side is wrong.
- Fix the README where it has drifted: the rate limit is per address per project, and the size is quoted as 1.4 KB and 1.5 KB in two places.

### 0.3: Read the numbers

- `ReadableStore`, `readCounts`, `summarize`; `supabaseStore` reads through `peepless_counts`.
- `createStatsHandler`, added to `openapi.yaml` and to both starters.
- `npx peepless report`: the last 30 days in the terminal, from the same environment variables the starter uses.
- `npx peepless doctor`: checks the table exists, the key works and the endpoint answers a test beacon. Most "nothing shows up" reports are one of those three.
- A stats-page recipe in the README and `llms.txt`, built on `summarize`.

### 0.4: Run anywhere, for real

- `postgresStore` (Neon, plain Postgres, anything with a query function) and its migration.
- One store that isn't Postgres, to prove the `Store` contract holds: Cloudflare D1 is the likely one.
- `peepless/testing` and the conformance run in CI.
- Starters for Cloudflare Workers, and one of SvelteKit or Astro.
- Smoke tests on Deno, Bun and workerd, next to the Node one, so the "no Node-only APIs" rule is checked and not just intended.
- Campaign tags: `campaigns` on the server, `?ref=` on the client, `via:` counters. This adds a beacon
  field, so the README's privacy text, `openapi.yaml` and the dashboard endpoint change in the same release.
- `respectGPC`.
- `address` and `isBot` options. Document plainly that the built-in rate limit is per instance.
- Raise `engines.node` to 20. CI already tests 20 and 24, and 18 is past end of life.

### 0.5: The site

- mattblack.space/tools/peepless: what it is, the two-minute setup, the HTTP reference rendered from `openapi.yaml`, the function reference generated from the
  package's own types, the counter document, and the privacy text to copy.
- A live demo that shows the beacon being sent and the counters it becomes.
- The site counts itself with peepless and shows its own numbers publicly, built on `readCounts`. It is the reference stats page.
- `homepage` in `package.json` points at the site.
- `SECURITY.md`, issue templates, and a short "write your own store" guide.

### 1.0: Freeze

- A release candidate running on Matt's three apps and the site for two weeks.
- No breaking changes in this release: they all landed in 0.x.
- Starters pin `peepless@1` (the Edge Function currently imports `npm:peepless@0/server`).
- A written semver policy: what the public tier, the contracts and the bot and source lists each promise.
  Adding a bot or a source changes counts slightly and ships in a minor release.
- A migration guide from 0.1, collected from the CHANGELOG's breaking-change lines.

## Not in 1.0, on purpose

- **Unique visitors, sessions, funnels, retention.** All need something that identifies a person. That is the one thing peepless doesn't have.
- **Full URLs, search terms, free-text properties on events.** A counter name comes from a list the server holds, never from the browser.
- **Browser, device or screen breakdowns.** They would mean keeping something derived from the user agent.
- **Real-time views.** The unit is a day.
- **A hosted service.** Your database, your numbers.
- **A prebuilt dashboard UI in the package.** 1.0 ships the read API and the site as a worked example. A drop-in page can come after, once the read API has been used for a while.

## Decided

Matt settled these on 2026-12-04:

1. **Breaking changes are fine before 1.0.** Do the package right and update the three apps that use it.
2. **Documentation follows the OpenAPI standard.** `openapi.yaml` describes the HTTP surface. OpenAPI
   has no way to describe a function you import, so `start`, `track`, `createHandler` and the rest are
   documented from their TypeScript types and doc comments, on the same site.
3. **Campaign tags: yes**, in 0.4, as an allow-list on the server.
4. **Global Privacy Control: not honoured by default**, with `respectGPC: true` for those who want it.
5. **Days stay UTC.**
6. **The dashboard endpoint** gets checked against `openapi.yaml` in 0.2. This roadmap was written without reading mtblck/dashboard.
