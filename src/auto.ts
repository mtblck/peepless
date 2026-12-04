/**
 * The drop-in build: copy dist/peepless.js into the app's public/ folder and load it
 * same-origin, so a `script-src 'self'` CSP needs nothing new:
 *
 *   <script src="/peepless.js" data-project="my-app" data-host="example.com"
 *           data-routes="/ /app/* /docs/*" defer></script>
 *
 * Optional: data-endpoint (default /api/peepless) and data-ignore-param (default peepless-ignore).
 *
 * Then `window.peepless.track('copied')` from anywhere on the page.
 */
import { start, track } from './index'

declare global {
  interface Window {
    peepless?: { track: typeof track }
  }
}

const el = document.currentScript as HTMLScriptElement | null
const d = el?.dataset
if (d?.project && d.host) {
  start({
    project: d.project,
    host: d.host,
    endpoint: d.endpoint || undefined,
    ignoreParam: d.ignoreParam || undefined,
    routes: d.routes ? d.routes.split(/\s+/).filter(Boolean) : undefined,
  })
}
window.peepless = { track }
