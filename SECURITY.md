# Security policy

## Supported versions

Only the latest minor release gets fixes. Before 1.0 that means the newest 0.x; from 1.0 on, the newest 1.x.

| Version | Supported |
| --- | --- |
| 1.0.0 release candidates (`next`) | Yes |
| 0.5.x (`latest`) | Yes |
| Older | No |

## Reporting a vulnerability

Please don't open a public issue. Use GitHub's private reporting instead:
[Report a vulnerability](https://github.com/mtblck/peepless/security/advisories/new).

Say what you found, the version, and the smallest steps that show it. You'll get a reply within a week,
and a fix or a plan within 30 days. You'll be credited in the advisory unless you'd rather not be.

## What counts

- Anything that lets the handler store or send something about a person: an IP, a URL, a user agent,
  an identifier, or free text from the browser in a counter name.
- Anything that leaks the service-role key or the stats token, or lets the stats endpoint answer without one.
- A way to write to another project's counters, or to rows outside `peepless.counts`.
- Code in the browser client that runs anything it receives.

## What doesn't

- **Inflated counts.** The beacon endpoint is public by design, so anyone can send real-looking beacons.
  The origin check, the bot filter and the per-address rate limit make that harder, not impossible.
  Counts are a good guess, not an audit.
- **The rate limit being per instance** on serverless hosts. It's documented, and the `address` option
  (coming in 0.4) lets you choose which header to trust.
- Findings that need the service-role key to already be in an attacker's hands.
