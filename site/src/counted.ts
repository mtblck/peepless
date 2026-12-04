// What the site counts about itself, shared by the client (main.ts) and the endpoint (api/).
const BASE = '/tools/peepless/'

export const COUNTED = {
  project: 'peepless-site',
  origin: 'https://mattblack.space',
  host: 'mattblack.space',
  endpoint: `${BASE}api/peepless/`,
  stats: `${BASE}api/stats/`,
  /** The folios and the docs appendices; anything else counts as page:other. */
  routes: [BASE, ...['setup', 'demo', 'reference', 'counters', 'privacy', 'stats'].map((p) => `${BASE}${p}/`), `${BASE}docs/*`],
  /** The copy buttons and the demo, by what they're for. */
  events: ['copied_install', 'copied_prompt', 'copied_privacy_text', 'sent_demo_beacon'],
} as const
