/**
 * peepless/testing: the store contract as one function, so a store for any database can prove
 * it behaves like the built-in ones. It needs no test runner: it throws on the first broken rule.
 *
 *   import { testStore } from 'peepless/testing'
 *   it('is a peepless store', () => testStore(() => myStore(db)))
 *
 * It writes under project names starting "peepless-test-", one fresh name per check, and on
 * days in 2000-01, so it can share a database with real counts without touching them.
 */
import type { ReadableStore, Store } from './server'

export interface TestStoreOptions {
  /** How many adds of one counter run at once in the atomicity check. Default 25. */
  concurrency?: number
}

class StoreContractError extends Error {
  override name = 'StoreContractError'
}

function check(ok: boolean, rule: string, detail: unknown): void {
  if (!ok) throw new StoreContractError(`peepless store contract: ${rule}. Got ${JSON.stringify(detail)}`)
}

const readable = (s: Store): s is ReadableStore => typeof (s as ReadableStore).read === 'function'

/**
 * Runs the store contract against stores from `makeStore` and resolves when every rule holds:
 * - adds are atomic: concurrent adds of one counter all count
 * - a counter named twice in one add counts once
 * - an add with no counters changes nothing
 * - read returns what was added, as { day: "YYYY-MM-DD", counter, count: number }, for that
 *   project only, with since and until both inclusive
 * A store without `read` is checked for the write rules it can show without one (that adds resolve).
 */
export async function testStore(makeStore: () => Store | Promise<Store>, opts: TestStoreOptions = {}): Promise<void> {
  const n = opts.concurrency ?? 25
  const run = Math.random().toString(36).slice(2, 10)
  let i = 0
  const fresh = () => `peepless-test-${run}-${i++}`
  const store = await makeStore()
  check(typeof store?.add === 'function', 'a store has add(project, counters, day)', typeof store?.add)

  if (!readable(store)) {
    await store.add(fresh(), ['pageview', 'visit'], '2000-01-01')
    await store.add(fresh(), [], '2000-01-01')
    return
  }
  const read = async (p: string, since = '2000-01-01', until = '2000-01-31') => {
    const rows = await store.read(p, since, until)
    check(Array.isArray(rows), 'read resolves to an array', rows)
    return rows
  }
  const total = (rows: { counter: string; count: number }[], counter: string) => rows.filter((r) => r.counter === counter).reduce((a, r) => a + r.count, 0)

  {
    const p = fresh()
    await store.add(p, ['pageview', 'visit', 'from:search'], '2000-01-02')
    const rows = await read(p)
    // Compared field by field, so a store may return the keys in any order.
    const sorted = rows.map((r) => ({ day: r.day, counter: r.counter, count: r.count })).sort((a, b) => (a.counter < b.counter ? -1 : 1))
    check(
      JSON.stringify(sorted) ===
        JSON.stringify([
          { day: '2000-01-02', counter: 'from:search', count: 1 },
          { day: '2000-01-02', counter: 'pageview', count: 1 },
          { day: '2000-01-02', counter: 'visit', count: 1 },
        ]),
      'read returns exactly what was added, as { day, counter, count } with a numeric count',
      rows,
    )
  }
  {
    const p = fresh()
    await store.add(p, ['human', 'human'], '2000-01-03')
    check(total(await read(p), 'human') === 1, 'a counter named twice in one add counts once', await read(p))
  }
  {
    const p = fresh()
    await store.add(p, [], '2000-01-03')
    check((await read(p)).length === 0, 'an add with no counters changes nothing', await read(p))
  }
  {
    const p = fresh()
    await Promise.all(Array.from({ length: n }, () => store.add(p, ['pageview'], '2000-01-04')))
    check(total(await read(p), 'pageview') === n, `adds are atomic: ${n} concurrent adds of one counter count ${n}`, await read(p))
  }
  {
    const p = fresh()
    const other = fresh()
    for (const day of ['2000-01-05', '2000-01-06', '2000-01-07', '2000-01-08']) await store.add(p, ['pageview'], day)
    await store.add(other, ['pageview'], '2000-01-06')
    const rows = await read(p, '2000-01-06', '2000-01-07')
    check(
      rows.length === 2 && rows.every((r) => r.day === '2000-01-06' || r.day === '2000-01-07'),
      'read returns one project only, from since to until, both inclusive',
      rows,
    )
  }
}
