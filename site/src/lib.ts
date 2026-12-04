export const $ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => r.querySelector(s) as T
export const $$ = <T extends Element = HTMLElement>(s: string, r: ParentNode = document) => [...r.querySelectorAll(s)] as T[]
export const esc = (s: unknown) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]!)
export const fmt = (n: number) => n.toLocaleString('en-US')
export const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches
export const wait = (ms: number) => new Promise((r) => setTimeout(r, reduce ? Math.min(ms, 120) : ms))
/** Today's UTC day as MM-DD, the way the ledgers label it. */
export const today = () => new Date().toISOString().slice(5, 10)
