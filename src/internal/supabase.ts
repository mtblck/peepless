/** Talking to Supabase's REST API, for supabaseStore and the CLI. Internal. */
import type { CountRow } from './counters'

export interface SupabaseOptions {
  url: string
  key: string
  fetch?: typeof fetch
}

/** Rows asked for per request: PostgREST's default cap. */
const PAGE = 1000

export function supabase(opts: SupabaseOptions) {
  const f = opts.fetch ?? fetch
  // A missing URL or key (an unset env var at import time) fails on the first call, not on load.
  const url = String(opts.url ?? ''), key = String(opts.key ?? '')
  const base = `${url.replace(/\/+$/, '')}/rest/v1/rpc/`
  // Legacy service_role keys are JWTs and go in Authorization too; new sb_secret_ keys go in apikey alone.
  const headers: Record<string, string> = { apikey: key, 'Content-Type': 'application/json' }
  if (key.startsWith('eyJ')) headers.Authorization = `Bearer ${key}`
  const call = (fn: string, args: unknown, query = '') => f(base + fn + query, { method: 'POST', headers, body: JSON.stringify(args) })
  const fail = async (res: Response) => new Error(`Supabase answered ${res.status}: ${(await res.text()).slice(0, 200)}`)
  return {
    call,
    async add(project: string, counters: readonly string[], day: string) {
      const res = await call('peepless_add', { p_project: project, p_counters: counters, p_day: day })
      if (!res.ok) throw await fail(res)
    },
    /** Rows from peepless_counts, for one project or all, paged past the row cap. */
    async rows(since: string, until: string, project?: string): Promise<(CountRow & { project: string })[]> {
      const out: (CountRow & { project: string })[] = []
      // Pages until one comes back empty: a project's API "max rows" may be set below PAGE,
      // so a short page doesn't mean the end.
      for (let offset = 0; ; ) {
        const filter = project ? `project=eq.${encodeURIComponent(project)}&` : ''
        const res = await call('peepless_counts', { p_since: since, p_until: until }, `?${filter}order=day.asc,project.asc,counter.asc&limit=${PAGE}&offset=${offset}`)
        if (!res.ok) throw await fail(res)
        const page = (await res.json()) as { day: string; project: string; counter: string; count: number | string }[]
        for (const r of page) out.push({ day: String(r.day).slice(0, 10), project: r.project, counter: r.counter, count: Number(r.count) })
        if (!page.length) return out
        offset += page.length
      }
    },
  }
}
