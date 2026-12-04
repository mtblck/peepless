/** postgresStore: counts in any Postgres, through a function that runs one SQL statement. */
import type { ReadableStore } from '../server'
import type { CountRow } from './counters'

/**
 * Runs one SQL statement with $1-style parameters and resolves to its rows. Adapters:
 * - pg:          (text, params) => pool.query(text, params).then((r) => r.rows)
 * - postgres.js: (text, params) => sql.unsafe(text, params)
 * - Neon:        (text, params) => neon(process.env.DATABASE_URL).query(text, params)
 */
export type Query = (text: string, params: unknown[]) => Promise<readonly Record<string, unknown>[]>

// One statement, so an add is atomic: concurrent adds of a counter all count, and a counter
// named twice in one call counts once. At most 8 counters per call, as peepless_add allows.
const ADD = `insert into peepless.counts (day, project, counter, count)
select $1::date, $2::text, c, 1 from (select distinct unnest(($3::text[])[1:8]) as c) as counters
on conflict (day, project, counter) do update set count = peepless.counts.count + 1`

const READ = `select to_char(day, 'YYYY-MM-DD') as day, counter, count from peepless.counts
where project = $1 and day between $2::date and $3::date order by day, counter`

export function postgresStore(query: Query): ReadableStore {
  return {
    async add(project: string, counters: readonly string[], day: string): Promise<void> {
      if (counters.length) await query(ADD, [day, project, [...counters]])
    },
    async read(project: string, since: string, until: string): Promise<CountRow[]> {
      const rows = await query(READ, [project, since, until])
      return rows.map((r) => ({ day: String(r.day), counter: String(r.counter), count: Number(r.count) }))
    },
  }
}
