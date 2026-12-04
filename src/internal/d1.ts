/** d1Store: counts in Cloudflare D1 (SQLite), through its binding. */
import type { ReadableStore } from '../server'
import type { CountRow } from './counters'

/** The parts of a D1 binding peepless uses, so no Cloudflare types are needed to import it. */
export interface D1Like {
  prepare(sql: string): D1StatementLike
  batch(statements: D1StatementLike[]): Promise<unknown>
}
export interface D1StatementLike {
  bind(...values: unknown[]): D1StatementLike
  all<T = Record<string, unknown>>(): Promise<{ results: T[] }>
}

// The upsert of one counter. A batch runs its statements as one transaction, so an add is atomic.
const ADD = `insert into peepless_counts (day, project, counter, count) values (?1, ?2, ?3, 1)
on conflict (day, project, counter) do update set count = count + 1`
const READ = `select day, counter, count from peepless_counts
where project = ?1 and day between ?2 and ?3 order by day, counter`

export function d1Store(db: D1Like): ReadableStore {
  return {
    async add(project: string, counters: readonly string[], day: string): Promise<void> {
      const unique = [...new Set(counters)].slice(0, 8)
      if (unique.length) await db.batch(unique.map((c) => db.prepare(ADD).bind(day, project, c)))
    },
    async read(project: string, since: string, until: string): Promise<CountRow[]> {
      const { results } = await db.prepare(READ).bind(project, since, until).all<{ day: string; counter: string; count: number }>()
      return results.map((r) => ({ day: String(r.day), counter: String(r.counter), count: Number(r.count) }))
    },
  }
}
