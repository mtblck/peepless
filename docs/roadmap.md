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
- Leaving the public surface: `routeOf`, `blocked`, `readIgnoreParam`, `ignored`, `DEFAULT_ENDPOINT`,
  `DEFAULT_IGNORE_PARAM`. They stay exported and marked `@deprecated` through the 0.x releases, then go at 1.0.

**`peepless/server`**

```ts
createHandler(options: HandlerOptions): (req: Request) => Promise<Response>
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
  countries: Record<string, number>   // country:*
  pages: Record<string, number>       // page:*
  events: Record<string, number>
  days: { day: string; pageviews: number; visits: number; humans: number }[]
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
- `SOURCES`, `isBot`, `countryOf` and `sourceOf` stay public: they are what you compose a custom
  `sources`, `isBot` or `country` from.
- Leaving: `checkProjects`, `EVENT`, `utcDay`.

**`peepless/testing`** (new, small): `testStore(makeStore)` runs the store contract (adds are
atomic, a repeated counter in one call counts once, reads return what was added) against any store.
The built-in stores pass it in CI, and someone writing a store for another database gets the same check.

**The drop-in script:** the `data-*` attributes and `window.peepless`.

### Contracts: versioned, and they change more slowly than code

These live in people's databases and in mtblck/dashboard, so they get their own documents and a stricter rule.

- **Wire format** (`docs/wire.md`): the POST body `{ project, event, visit?, ref?, route? }`, sent as
  plain text, and the status codes. Rule: fields are only ever added, a server ignores fields it
  doesn't know, and a client never requires a new server. That rule is already how the handler
  behaves; writing it down is what lets the dashboard's `/boards/api/events` and this package move separately.
- **Counter names** (`docs/counters.md`): the grammar (`pageview`, `visit`, `human`, `from:<key>`,
  `country:<cc>`, `page:<pattern>`, and events matching `[a-z][a-z0-9_]{0,39}`). A name, once written
  to someone's table, is never renamed or given a new meaning.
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

Each is one minor release. Nothing before 1.0 breaks an app already running 0.1.

### 0.2: Decide the surface

- Split `src/internal/` and add the export snapshot to `npm run check`.
- Deprecate the stray exports.
- Client: `host` as a list, `optOut` / `optIn` / `isOptedOut`, `debug`, `counting` and `reason`, typed events.
- Client: decide what a navigation is and test it (`replaceState`, hash routers, a page restored from the back/forward cache).
- Client: `track` before `start` is queued and sent once `start` runs, so import order stops mattering.
- Write `docs/wire.md` and `docs/counters.md`.
- Fix the README where it has drifted: the rate limit is per address per project, and the size is quoted as 1.4 KB and 1.5 KB in two places.

### 0.3: Read the numbers

- `ReadableStore`, `readCounts`, `summarize`; `supabaseStore` reads through `peepless_counts`.
- `npx peepless report`: the last 30 days in the terminal, from the same environment variables the starter uses.
- `npx peepless doctor`: checks the table exists, the key works and the endpoint answers a test beacon. Most "nothing shows up" reports are one of those three.
- A stats-page recipe in the README and `llms.txt`, built on `summarize`.

### 0.4: Run anywhere, for real

- `postgresStore` (Neon, plain Postgres, anything with a query function) and its migration.
- One store that isn't Postgres, to prove the `Store` contract holds: Cloudflare D1 is the likely one.
- `peepless/testing` and the conformance run in CI.
- Starters for Cloudflare Workers, and one of SvelteKit or Astro.
- Smoke tests on Deno, Bun and workerd, next to the Node one, so the "no Node-only APIs" rule is checked and not just intended.
- `address` and `isBot` options. Document plainly that the built-in rate limit is per instance.
- Raise `engines.node` to 20. CI already tests 20 and 24, and 18 is past end of life.

### 0.5: The site

- mattblack.space/tools/peepless: what it is, the two-minute setup, the API reference, the wire and counter documents, and the privacy text to copy.
- A live demo that shows the beacon being sent and the counters it becomes.
- The site counts itself with peepless and shows its own numbers publicly, built on `readCounts`. It is the reference stats page.
- `homepage` in `package.json` points at the site.
- `SECURITY.md`, issue templates, and a short "write your own store" guide.

### 1.0: Freeze

- A release candidate running on Matt's apps and the site for two weeks.
- Remove the deprecated exports. This is the only breaking change, and it only touches undocumented names.
- Starters pin `peepless@1` (the Edge Function currently imports `npm:peepless@0/server`).
- A written semver policy: what the public tier, the contracts and the bot and source lists each promise.
  Adding a bot or a source changes counts slightly and ships in a minor release.
- A migration note from 0.1.

## Not in 1.0, on purpose

- **Unique visitors, sessions, funnels, retention.** All need something that identifies a person. That is the one thing peepless doesn't have.
- **Full URLs, search terms, free-text properties on events.** A counter name comes from a list the server holds, never from the browser.
- **Browser, device or screen breakdowns.** They would mean keeping something derived from the user agent.
- **Real-time views.** The unit is a day.
- **A hosted service.** Your database, your numbers.
- **A prebuilt dashboard UI in the package.** 1.0 ships the read API and the site as a worked example. A drop-in page can come after, once the read API has been used for a while.

## Decisions for Matt

1. **Campaign tags.** A newsletter or an app link arrives with no referrer and counts as `direct`.
   A fix that fits the rules: the server lists allowed tags (`campaigns: ['newsletter', 'launch']`), the
   client sends `?ref=` only when present, and anything not listed counts as `other`. It is a new
   beacon field, so it needs the README's privacy text and the dashboard endpoint changed with it.
   Suggested: yes, in 0.4, because "where from" is half the point and `direct` hides a lot of it.
2. **Global Privacy Control.** Peepless stores nothing about a person, so there is nothing for GPC to
   forbid, and honouring it would undercount. Suggested: don't honour it by default, say why in the
   README, and offer `respectGPC: true` for people who want it.
3. **Time zone.** Days are UTC. A per-project time zone is easy on the server but changes what a row
   means. Suggested: stay UTC for 1.0 and say so in `docs/counters.md`.
4. **The dashboard endpoint.** This roadmap was written without reading mtblck/dashboard. Before
   `docs/wire.md` is called frozen, check `/boards/api/events` against it, in particular that it ignores unknown fields.
