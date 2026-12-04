/**
 * The beacon: everything the browser sends, as one small JSON object in a plain-text POST
 * (so sendBeacon needs no CORS preflight). openapi.yaml is the contract; this is its shape
 * in code, and the limits the handler enforces. Internal: not exported from the package.
 */
export interface Beacon {
  /** The project's slug. */
  project: string
  /** "pageview", "human", or one of the project's own events. */
  event: string
  /** On a page view: true when this is the first page of a visit from another site, or from none. */
  visit?: true
  /** On a visit: the referring site's hostname, or "" for none. Never a path. */
  ref?: string
  /** On a page view: the page-type pattern the path matched ("/docs/*"), or "/_other". Never the path. */
  route?: string
  /**
   * On a visit that arrived with ?ref= (or ?utm_source=): the tag when the site lists it in
   * `campaigns`, else "other". The raw value never leaves the browser.
   */
  via?: string
}

/** A beacon is under 300 bytes; anything over this is refused before it is parsed. */
export const MAX_BODY = 1024
export const PROJECT = /^[a-z0-9][a-z0-9-]{0,63}$/
/** Event names: lowercase, digits and underscores; never one of the built-in counters. */
export const EVENT = /^[a-z][a-z0-9_]{0,39}$/
export const BUILT_IN: readonly string[] = ['pageview', 'visit', 'human']
/** Route patterns: what fits a counter name in starters/supabase/schema.sql once "page:" is in front. */
/** Campaign tags: lowercase letters, digits, - and _. "other" is what an unlisted tag counts as. */
export const CAMPAIGN = /^[a-z0-9][a-z0-9_-]{0,39}$/
export const ROUTE = /^\/[A-Za-z0-9_\-.[\]/*]{0,99}$/
