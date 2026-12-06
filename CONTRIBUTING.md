# Contributing to peepless

Thanks for helping. By taking part you agree to the [code of conduct](CODE_OF_CONDUCT.md). Peepless is small on purpose, so the bar for adding things is "does a small app
need this to know whether anyone uses it?", and the bar for privacy is fixed: nothing about one person
is ever stored or sent.

## Before you start

- **A bug:** open an issue with the bug template, or go straight to a pull request if the fix is small.
- **A feature:** open an issue first. Anything that adds a field to the beacon, a counter name or a
  column has to fit [the privacy model](README.md#whats-never-counted) and
  [the 1.0 promise](docs/semver.md), so it's worth agreeing on the shape before writing it.
- **A security problem:** don't open an issue. See [SECURITY.md](SECURITY.md).

## Working on it

```sh
npx npm@11 install   # npm 10 crashes resolving jsdom's optional peers
npm test             # unit tests, the store contract on PGlite and Miniflare, the OpenAPI replay
npm run check        # what CI runs: typecheck, tests, build, the 2 KB budget, smoke tests, pack
```

The site is its own package in `site/`: `cd site && npx npm@11 install && npm run build && npm run verify`.

## What a pull request needs

- `npm run check` passing. It fails on purpose when:
  - the browser bundle passes 2 KB gzipped,
  - the public exports change (`npm run exports -- --update` if that's deliberate),
  - `openapi.yaml`'s examples stop matching what the handler does.
- A line in `CHANGELOG.md` under the next version, saying what changed for someone using it.
- If it changes what's sent, counted or stored: the README's privacy text and `llms.txt` updated with it.
- No new runtime dependencies. The client and the server have none.

Contracts are checked, not just written: if you change the beacon, update `openapi.yaml` and its
examples; if you change a counter name, it's a breaking change (see `docs/semver.md` and `docs/counters.md`).

## Releases

A maintainer bumps `version` in a pull request; merging it publishes to npm with provenance.
