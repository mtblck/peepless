/** Page-type patterns, as the client matches them. Internal: not exported from the package. */

/** What a path matching none of the patterns is sent as. The server counts it as page:other. */
export const OTHER_ROUTE = '/_other'

/**
 * The first pattern a path matches, "/_other" for none. "/" is exact, "/docs/*" is /docs and
 * everything under it, "/figures/[id]" is one non-empty segment. Trailing slashes don't matter.
 */
export function routeOf(path: string, routes: readonly string[]): string {
  const clean = (p: string) => (p.length > 1 ? p.replace(/\/+$/, '') : p)
  const p = clean(path)
  const parts = p.split('/')
  for (const pattern of routes) {
    if (pattern.endsWith('/*')) {
      const base = clean(pattern.slice(0, -2) || '/')
      if (base === '/' || p === base || p.startsWith(`${base}/`)) return pattern
      continue
    }
    const want = clean(pattern).split('/')
    if (want.length === parts.length && want.every((w, i) => (/^\[[^\]/]+\]$/.test(w) ? parts[i] !== '' : w === parts[i]))) return pattern
  }
  return OTHER_ROUTE
}
