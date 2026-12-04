# tallyjar

Cookieless, privacy-first usage counts for a small web app: page views, visits
and where they came from, engaged visits, and named "used it" events. About
1.4 KB gzipped, no dependencies.

It sends a tiny JSON beacon to a same-origin path that your host rewrites to a
counter which keeps **daily totals only**: no cookie, no id, no IP address, no
URL and no user agent is stored. It was written for the counter behind
[mattblack.space](https://mattblack.space) (`docs/events.md` in
[mtblck/dashboard](https://github.com/mtblck/dashboard)); the wire format is
small enough to point at your own.

## What it sends

| When | Body |
| --- | --- |
| Every page view, including client-side navigations | `{ project, event: "pageview", route? }` |
| The first page of a visit from another site (or none) | adds `visit: true, ref: "<referrer hostname or empty>"` |
| Once per visit, on the first real tap, click, key or wheel, or after 10 s on screen | `{ project, event: "human" }` |
| `track("copied")` | `{ project, event: "copied" }` |

`route` is the page-type **pattern** the path matches (`/docs/*`), never the
path, and `/_other` when none does.

Nothing is sent when the page isn't on your live hostname (localhost and
preview deployments), in automated browsers (`navigator.webdriver`: Playwright,
Puppeteer, Selenium), while a page is prerendered and not yet shown, or on a
device opted out with `?mb-ignore` (any page, once; `?mb-ignore=off` undoes it).
The opt-out lives in that site's local storage and is never sent.

## Use it in a bundled app

```js
import { start, track } from 'tallyjar'

start({ project: 'inlay', host: 'inlaytrace.com', routes: ['/', '/app/*', '/docs/*'] })

// When the thing the app is for has finished, once per action:
track('traced', file.name) // with a key: at most once per key per page load
track('downloaded')
```

## Or drop it into a static site

Copy `node_modules/tallyjar/dist/tallyjar.js` into `public/` and load it from
your own origin, so `script-src 'self'` keeps working:

```html
<script src="/tallyjar.js" data-project="inlay" data-host="inlaytrace.com" data-routes="/ /app/* /docs/*" defer></script>
```

Then `window.tallyjar.track('copied')`.

## The endpoint

Rewrite `/_mb/events` (or pass `endpoint`) to the counter, before any SPA
fallback. On Vercel:

```json
{ "source": "/_mb/events", "destination": "https://mattblack.space/boards/api/events" }
```

`sendBeacon` with a string body is a `text/plain` POST, so there is no CORS
preflight and navigation never cancels it. Counts are best effort: good for
"is anyone using this?", not for billing.

## License

MIT
