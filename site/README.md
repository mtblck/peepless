# The peepless site

The site at [mattblack.space/tools/peepless](https://mattblack.space/tools/peepless/): what peepless is,
the setup, a demo, the reference, the counter names, the privacy text, a stats page, and the repo's
docs rendered as appendices. It's the "Daybook" design: each page a folio in an accountant's book,
Pine only on the margin rule.

```sh
cd site
npx npm@11 install
npm run dev        # http://localhost:5173/tools/peepless/
npm run build      # dist/, then hosting:check
npm run verify     # every page in Chromium with the production CSP, two widths, both themes
```

## How it's built

- **Static pages, no framework.** Each page is a stub in `pages/` (one `<!--page {...}-->` line and
  its sections). `build/pages.ts` is a small Vite plugin that wraps it in the shared head, header and
  footer. Every page is a real file at its real path, so it works without JavaScript and needs no
  SPA fallback.
- **What can be read from the repo is.** At build time the plugin renders `README.md`, `llms.txt`,
  `CHANGELOG.md` and `SECURITY.md` into `/docs/*/`, includes the starter files and the table from
  `schema.sql` verbatim, takes the AI prompt and the privacy paragraph from the README, inlines the
  logo from `brand/`, and builds the `from:` table from the handler's own `SOURCES`. A change to any
  of those shows up on the next deploy.
- **The reference is generated** (`build/reference.ts`): the HTTP half from `openapi.yaml`, examples
  included, and the functions from each export in `scripts/exports.txt`, read from the package's source
  with its doc comments. The counters page renders `docs/counters.md`.
- **The demo runs the real handler.** `src/handler.ts` imports `createHandler` from `../src/server.ts`
  and calls it with a request object built in the page, against a store that only reports what it was
  asked to add. The status codes, counters and bot filter on the demo and home pages are the
  package's, not a copy. (A browser `Request` drops `Origin` and `User-Agent`, so the request is a
  plain object with a standalone `Headers`.)
- **The site counts itself** with the published `peepless` package: `src/main.ts` starts the client
  (only on mattblack.space), the copy buttons and the demo track events, and `api/peepless.ts` is the
  counter. `src/counted.ts` holds the project, routes and events both sides use.
- **The stats page is live**: `api/stats.ts` answers the last 30 days with `readCounts` and `summarize`,
  public and cached for 10 minutes, with countries under 10 visits folded into "others". Until it
  answers (no database yet, or `vite preview`), the page shows seeded sample data and says so.
  `npm run verify` stubs the endpoint so the live path is drawn.

## Hosting

The site deploys as its own Vercel project, and mattblack.space proxies `/tools/peepless/*` to it.

- Files are built to `dist/tools/peepless/`, the same path on both domains, so the proxy passes
  paths through unchanged. `dist/404.html` is a copy of the 404 page, where Vercel looks for it.
- `vercel.json` owns the headers. The CSP is `script-src 'self'`, so there are no inline scripts:
  `public/theme.js` sets the saved theme before first paint as a file. Fonts are self-hosted from
  `@fontsource`, and nothing loads from another origin.
- `npm run build` ends with `hosting:check`, which fails on a changed output path, a weaker
  `script-src`, a missing redirect, an inline script, a link outside `/tools/peepless/` or a font
  from Google.
- `vite preview` serves the headers from `vercel.json`, so `npm run verify` sees the real CSP.

Vercel project: import the repo with **Root Directory `site`**, framework Vite. Then add the rewrite
`/tools/peepless/(.*)` → `https://<production domain>/tools/peepless/$1` in mb-portfolio.

Counting: run `starters/supabase/schema.sql` on a Supabase project and set `SUPABASE_URL` and
`SUPABASE_SERVICE_ROLE_KEY` on the Vercel project. `vercel.json` rewrites `/tools/peepless/api/peepless/`
and `/tools/peepless/api/stats/` to the functions in `api/` (the only rewrites `hosting:check` allows).
