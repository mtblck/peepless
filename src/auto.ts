/**
 * The drop-in build: copy dist/tallyjar.js into the app's public/ folder and load it
 * same-origin, so a `script-src 'self'` CSP needs nothing new:
 *
 *   <script src="/tallyjar.js" data-project="inlay" data-host="inlaytrace.com"
 *           data-routes="/ /app/* /docs/*" defer></script>
 *
 * Then `window.tallyjar.track('copied')` from anywhere on the page.
 */
import { start, track } from './index'

declare global {
  interface Window {
    tallyjar?: { track: typeof track }
  }
}

const el = document.currentScript as HTMLScriptElement | null
const d = el?.dataset
if (d?.project && d.host) {
  start({
    project: d.project,
    host: d.host,
    endpoint: d.endpoint || undefined,
    routes: d.routes ? d.routes.split(/\s+/).filter(Boolean) : undefined,
  })
}
window.tallyjar = { track }
