// Every built-in store against the store contract in peepless/testing, on a real database
// where there is one: Postgres (PGlite), D1 (Miniflare's), and Supabase's own SQL functions
// behind a stand-in for its REST API.
import { PGlite } from '@electric-sql/pglite'
import { Miniflare } from 'miniflare'
import { afterAll, describe, expect, it } from 'vitest'
import d1Migration from '../starters/cloudflare/migrations/0001_peepless.sql?raw'
import pgMigration from '../starters/postgres/0001_peepless.sql?raw'
import supabaseSchema from '../starters/supabase/schema.sql?raw'
import { d1Store, memoryStore, postgresStore, supabaseStore, type Store } from './server'
import { testStore } from './testing'

// PGlite is one connection, so for the Postgres-backed stores the atomicity check runs its adds
// one after another; it proves the SQL, not concurrency. A read-then-write store still fails it.
// Starting PGlite or Miniflare can take several seconds on a busy machine.
const DB_TIMEOUT = 30_000

describe('the store contract', () => {
  it('memoryStore keeps it', () => testStore(() => memoryStore()))

  it('accepts rows whose keys come in another order', () =>
    testStore(() => {
      const m = memoryStore()
      return { add: m.add, read: async (p: string, s: string, u: string) => (await m.read(p, s, u)).map(({ day, counter, count }) => ({ count, counter, day })) }
    }))

  it('postgresStore keeps it, and its migration runs twice', async () => {
    const pg = new PGlite()
    await pg.exec(pgMigration)
    await pg.exec(pgMigration)
    await testStore(() => postgresStore((text, params) => pg.query(text, params).then((r) => r.rows as Record<string, unknown>[])))
    await pg.close()
  }, DB_TIMEOUT)

  describe('d1Store', () => {
    const mf = new Miniflare({ modules: true, script: 'export default { fetch: () => new Response() }', d1Databases: ['DB'] })
    afterAll(() => mf.dispose())
    it('keeps it, and its migration runs twice', async () => {
      const db = await mf.getD1Database('DB')
      await db.exec(d1Migration.replace(/--.*$/gm, '').replace(/\s+/g, ' ').trim())
      await db.exec(d1Migration.replace(/--.*$/gm, '').replace(/\s+/g, ' ').trim())
      await testStore(() => d1Store(db))
    }, DB_TIMEOUT)
  })

  it('supabaseStore keeps it, through schema.sql run twice', async () => {
    const pg = new PGlite()
    await pg.exec('create role anon; create role authenticated; create role service_role;')
    await pg.exec(supabaseSchema)
    await pg.exec(supabaseSchema)
    // Just enough of PostgREST: the two RPCs, with eq filters, order, limit and offset.
    const fake = (async (input: string, init: RequestInit) => {
      const url = new URL(input)
      const args = JSON.parse(init.body as string)
      const fn = url.pathname.split('/').pop()
      if (fn === 'peepless_add') {
        await pg.query('select public.peepless_add($1, $2::text[], $3::date)', [args.p_project, args.p_counters, args.p_day])
        return new Response(null, { status: 204 })
      }
      const project = url.searchParams.get('project')?.replace(/^eq\./, '')
      const { rows } = await pg.query(
        `select to_char(day, 'YYYY-MM-DD') as day, project, counter, count from public.peepless_counts($1::date, $2::date)
         where ($3::text is null or project = $3) order by day, project, counter limit $4 offset $5`,
        [args.p_since, args.p_until, project ?? null, Number(url.searchParams.get('limit') ?? 1000), Number(url.searchParams.get('offset') ?? 0)],
      )
      return Response.json(rows)
    }) as unknown as typeof fetch
    await testStore(() => supabaseStore({ url: 'https://ref.supabase.co', key: 'sb_secret_x', fetch: fake }))
    await pg.close()
  }, DB_TIMEOUT)

  it('fails a store that breaks a rule, saying which', async () => {
    const leaky = memoryStore()
    const broken: Store = { ...leaky, add: (p, counters, day) => Promise.all(counters.map((c) => leaky.add(p, [c], day))).then(() => {}) }
    await expect(testStore(() => broken)).rejects.toThrow(/named twice in one add counts once/)
  })
})
