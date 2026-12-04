/**
 * The drop-in build: copy dist/peepless.js into the app's public/ folder and load it
 * same-origin, so a `script-src 'self'` CSP needs nothing new:
 *
 *   <script src="/peepless.js" data-project="my-app" data-host="example.com"
 *           data-routes="/ /app/* /docs/*" defer></script>
 *
 * Optional: data-host may list several hosts separated by spaces; data-endpoint
 * (default /api/peepless); data-ignore-param (default peepless-ignore); data-debug
 * (present: log instead of sending); data-campaigns (space-separated tags); data-respect-gpc
 * (present: send nothing under Global Privacy Control); data-base (the path this app lives under,
 * when it shares its host with another site).
 *
 * Then `window.peepless.track('copied')` from anywhere on the page, and
 * `window.peepless.optOut()`, `optIn()` and `isOptedOut()` for a privacy page.
 */
import { isOptedOut, optIn, optOut, start, track } from './index'

declare global {
  interface Window {
    peepless?: { track: typeof track; optOut: typeof optOut; optIn: typeof optIn; isOptedOut: typeof isOptedOut }
  }
}

const list = (s?: string) => (s ? s.split(/\s+/).filter(Boolean) : undefined)
const el = document.currentScript as HTMLScriptElement | null
const d = el?.dataset
if (d?.project && d.host) {
  start({
    project: d.project,
    host: list(d.host)!,
    endpoint: d.endpoint || undefined,
    ignoreParam: d.ignoreParam || undefined,
    routes: list(d.routes),
    debug: d.debug !== undefined,
    campaigns: list(d.campaigns),
    respectGPC: d.respectGpc !== undefined,
    base: d.base || undefined,
  })
}
window.peepless = { track, optOut, optIn, isOptedOut }
