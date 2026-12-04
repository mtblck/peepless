---
order: 25
---

# Write your own store

A store is where the daily totals live. peepless ships four: `supabaseStore`, `postgresStore`,
`d1Store` (Cloudflare D1) and `memoryStore` (tests). Anything else (MySQL, Turso, DynamoDB, a
Redis hash) takes one object with two functions:

```ts
import type { ReadableStore } from 'peepless/server'

export function myStore(db: MyDb): ReadableStore {
  return {
    // Add one to each counter's total for this UTC day ("YYYY-MM-DD").
    async add(project, counters, day) {},
    // Every count for the project from since to until, both inclusive, as { day, counter, count }.
    async read(project, since, until) {
      return []
    },
  }
}
```

`add` is all `createHandler` needs. `read` is for `readCounts`, `summarize`'s callers,
`createStatsHandler` and `npx peepless report`.

## The rules

1. **An add is atomic.** Two beacons at once must both count, so use one upsert statement
   (`insert ... on conflict do update set count = <table>.count + 1`; Postgres needs the
   table name there, SQLite doesn't mind it) or a transaction, never a read
   followed by a write.
2. **A counter named twice in one add counts once.** De-duplicate first.
3. **An add with no counters changes nothing.**
4. **Read returns what was added**, for that project only, from `since` to `until` inclusive, with
   `day` as `YYYY-MM-DD` and `count` as a number (some drivers return big integers as strings).
5. **Days are UTC** and come from the handler. Don't put your database's own date in their place.
6. **Store nothing else.** One row per day, project and counter, holding a number.

## Check it

`peepless/testing` runs those rules against your store and throws on the first one it breaks.
It works with any test runner:

```ts
import { testStore } from 'peepless/testing'

it('is a peepless store', () => testStore(() => myStore(testDb)))
```

It writes under project names starting `peepless-test-` on days in January 2000, so it can run
against a database that holds real counts. The built-in stores run it in this repo's CI, on real
Postgres (PGlite), D1 (Miniflare) and Supabase's own SQL functions.
