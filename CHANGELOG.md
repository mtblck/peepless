# Changelog

## Unreleased (0.2)

0.2 decides the public surface. Breaking changes are allowed before 1.0; each has a line here saying what to change.

### Breaking

- `peepless` no longer exports `routeOf`, `blocked`, `readIgnoreParam`, `ignored`, `DEFAULT_ENDPOINT` or
  `DEFAULT_IGNORE_PARAM`. Use `isOptedOut()` in place of `ignored()`, and `start(...).reason` in place of
  `blocked(host)`. The others were internal; copy them if you relied on them.
- `peepless/server` no longer exports `checkProjects`, `EVENT` or `utcDay`. `createHandler` still checks its
  projects and throws on a mistake, so call it to validate a config.
- `history.replaceState` to a new path now counts a page view, as `pushState` does (Next.js `router.replace`,
  React Router `navigate(to, { replace: true })`). A `replaceState` that only changes the query or hash still doesn't.
- A page restored from the back/forward cache now counts a page view (not a visit).
- The localhost console hint names the reason by its code (`not-live`), and suggests `debug: true`.

### Added

- `host` takes a list of hostnames, and `data-host` a space-separated list.
- `optOut()`, `optIn()` and `isOptedOut()`, also on `window.peepless`. Opting in or out takes effect at once.
- `debug: true` (and `data-debug`): log each beacon instead of sending it, on any host.
- What `start` returns has `counting` and `reason` (a `Reason`: `no-browser`, `automated`, `not-live`,
  `no-beacon`, `opted-out` or `debug`).
- `start<'a' | 'b'>()` narrows `track` on what it returns to those event names. Types only.
- `track` calls made before `start` are held (up to 20) and sent once it runs; off the live site they're dropped.
- `openapi.yaml` (OpenAPI 3.1) describes the beacon endpoint and ships in the package (`peepless/openapi.yaml`).
  `npm run check` replays its examples against `createHandler`.
- `docs/counters.md`: the grammar of counter names, and the rule that from 1.0 they never change meaning.
- `npm run check` compares every public export with `scripts/exports.txt`.

### Fixed

- The README gave the rate limit as per project; it is per address per project. The size is now "under 2 KB"
  everywhere, which the build checks.

## 0.1.1

- First release published by the release workflow, with npm provenance. No code changes from 0.1.0.

## 0.1.0

- First release: the browser client (`peepless`, and the drop-in `dist/peepless.js`), the server handler
  (`peepless/server`) with the bot filter and country counts, the Supabase and Next.js starters, and `llms.txt`.
