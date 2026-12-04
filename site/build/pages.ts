// Turns each page stub in pages/ into a whole page: the shared head, header and footer,
// the brand SVGs, starter files included verbatim, and the repo's markdown rendered as
// the docs appendices. Everything is read from the repo at build time, so the site
// can't drift from the package, the starters or the README.
import { copyFileSync, readdirSync, readFileSync, statSync } from 'node:fs'
import { dirname, join, posix, relative, resolve } from 'node:path'
import { Marked, type Tokens } from 'marked'
import type { Plugin } from 'vite'
import { SOURCES } from '../../src/server.ts'
import { functionReference, httpReference } from './reference.ts'

export const SITE = resolve(import.meta.dirname, '..')
export const REPO = resolve(SITE, '..')
export const BASE = '/tools/peepless/'
export const ORIGIN = 'https://mattblack.space'
const GH = 'https://github.com/mtblck/peepless'

/** The seven folios, in nav order: id, path under BASE, name. */
export const FOLIOS = [
  ['home', '', 'Home'],
  ['setup', 'setup/', 'Setup'],
  ['demo', 'demo/', 'Demo'],
  ['reference', 'reference/', 'Reference'],
  ['counters', 'counters/', 'Counters'],
  ['privacy', 'privacy/', 'Privacy'],
  ['stats', 'stats/', 'Stats'],
] as const

/** The appendices: the repo's own docs, rendered from markdown. id, file, name, note. */
export const DOCS = [
  ['readme', 'README.md', 'Read me', ''],
  ['llms', 'llms.txt', 'llms.txt', 'The recipe coding assistants follow, the same file as <a href="https://unpkg.com/peepless/llms.txt">unpkg.com/peepless/llms.txt</a>.'],
  ['changelog', 'CHANGELOG.md', 'Changelog', ''],
  ['security', 'SECURITY.md', 'Security policy', ''],
  ['semver', 'docs/semver.md', 'What 1.0 promises', ''],
  ['migrating', 'docs/migrating.md', 'Moving to 1.0', ''],
] as const
const LETTERS = 'ABCDEF'

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const read = (p: string) => readFileSync(resolve(REPO, p), 'utf8')

/** A brand SVG from brand/, drawn in currentColor and hidden from screen readers (the link carries the name). */
function svg(file: string): string {
  return read(`brand/${file}`)
    .trim()
    .replace(/<title>.*?<\/title>/, '')
    .replace(/fill="#C94A1A"/g, 'fill="currentColor"')
    .replace('role="img" aria-label="Peepless"', 'aria-hidden="true" focusable="false"')
}

// ---- markdown ------------------------------------------------------------------------

const slug = (t: string) =>
  t.toLowerCase().replace(/<[^>]+>/g, '').replace(/&[a-z#0-9]+;/g, '').replace(/[^a-z0-9 -]/g, '').trim().replace(/\s+/g, '-')

/** Links between the docs stay on the site; other repo paths go to GitHub. `from` is the linking file. */
function docHref(href: string, from: string): string {
  if (href.startsWith('#') || /^[a-z]+:/i.test(href)) return href
  const [rel, hash] = href.split('#')
  const path = posix.normalize(posix.join(posix.dirname(from), rel))
  const tail = hash ? `#${hash}` : ''
  const doc = DOCS.find((d) => d[1] === path)
  if (doc) return `${BASE}docs/${doc[0]}/${tail}`
  // The counter-name contract is the counters folio.
  if (path === 'docs/counters.md') return `${BASE}counters/${tail}`
  return `${GH}/blob/main/${path}${tail}`
}

function renderDoc(file: string) {
  const toc: [string, string][] = []
  const md = new Marked({ gfm: true })
  md.use({
    renderer: {
      heading(this: { parser: { parseInline(t: Tokens.Generic[]): string } }, { tokens, depth }: Tokens.Heading) {
        const html = this.parser.parseInline(tokens)
        const id = slug(html)
        if (depth === 2) toc.push([id, html.replace(/<[^>]+>/g, '')])
        return `<h${depth} id="${id}">${html}</h${depth}>\n`
      },
      link(this: { parser: { parseInline(t: Tokens.Generic[]): string } }, { href, tokens }: Tokens.Link) {
        const h = docHref(href, file)
        return `<a href="${esc(h)}">${this.parser.parseInline(tokens)}</a>`
      },
    },
  })
  const src = read(file).replace(/^---\n[\s\S]*?\n---\n/, '')
    // The README's logo and badges are for GitHub: the site has its own header, and its CSP loads no outside images.
    .replace(/<!-- github-only -->[\s\S]*?<!-- \/github-only -->\n*/g, '')
  const html = (md.parse(src) as string).replace(/<table>/g, '<div class="scroll"><table>').replace(/<\/table>/g, '</table></div>')
  return { html, toc }
}

// ---- includes ------------------------------------------------------------------------

/**
 * <!--include src="starters/..."--> becomes that file's text, with comments dimmed.
 * from="create table" to=");" keeps the first line starting with `from` through the next line starting with `to`.
 */
function includes(body: string): string {
  return body.replace(/<!--include src="([^"]+)"(?: from="([^"]+)" to="([^"]+)")?-->/g, (_m, src: string, from?: string, to?: string) => {
    let lines = read(src).replace(/\n$/, '').split('\n')
    if (from && to) {
      const a = lines.findIndex((l) => l.startsWith(from))
      const b = lines.findIndex((l, i) => i > a && l.startsWith(to))
      if (a < 0 || b < 0) throw new Error(`pages: ${src} no longer has "${from}" … "${to}"`)
      lines = lines.slice(a, b + 1)
    }
    return lines.map((l) => (/^\s*(\/\/|--)/.test(l) ? `<span class="c">${esc(l)}</span>` : esc(l))).join('\n')
  })
}

/** <!--readme-quote heading="Your privacy page"--> becomes the first quote under that heading in README.md, so pasted text matches it. */
function readmeQuotes(body: string): string {
  return body.replace(/<!--readme-quote heading="([^"]+)"-->/g, (_m, heading: string) => {
    const section = read('README.md').split(/^## /m).find((s) => s.startsWith(heading + '\n'))
    const quote = section?.split('\n').filter((l) => l.startsWith('> ')).map((l) => l.slice(2)).join(' ')
    if (!quote) throw new Error(`pages: README.md has no quote under "## ${heading}"`)
    return new Marked().parseInline(quote) as string
  })
}

/**
 * <!--md src="docs/counters.md"--> becomes that file rendered, without its title, so a contract
 * in the repo is the page. <!--http-reference first="1"--> and <!--function-reference first="3"-->
 * become the generated reference (build/reference.ts).
 */
function generated(body: string): string {
  return body
    .replace(/<!--md src="([^"]+)"-->/g, (_m, src: string) => renderDoc(src).html.replace(/^<h1[^>]*>.*?<\/h1>\n?/, ''))
    .replace(/<!--http-reference first="(\d+)"-->/, (_m, n: string) => httpReference(REPO, Number(n)))
    .replace(/<!--function-reference first="(\d+)"-->/, (_m, n: string) => functionReference(REPO, Number(n)))
}

/** The from: table on the counters page, from the handler's own SOURCES list. */
function sourceRows(): string {
  const row = (k: string, hosts: string) => `<tr><td data-l="Key" class="code">from:${k}</td><td data-l="Referrer hosts">${hosts}</td></tr>`
  return [
    ...SOURCES.map((s) => row(s.key, s.hosts.map((h) => `<code>${esc(h)}</code>`).join(' '))),
    row('other', 'Any other site'),
    row('direct', 'No referrer: a typed URL, a bookmark, an app'),
  ].join('')
}

// ---- layout --------------------------------------------------------------------------

interface Meta {
  id: string
  title?: string
  description?: string
  doc?: string
}

function header(current: string, path: string, kind: string, no: string, of: string, name: string): string {
  const items = FOLIOS.map(([id, p, n], i) => {
    const cur = id === current ? ' aria-current="page"' : ''
    return `<li><a href="${BASE}${p}"${cur}><span>0${i + 1}</span>${n}</a></li>`
  }).join('\n    ')
  const docsCur = current === 'docs' ? ' aria-current="page"' : ''
  return `<a class="skip" href="#main">Skip to the content</a>
<header class="top">
 <div class="wrap bar">
  <a class="brand" href="${BASE}" aria-label="Peepless home">${svg('logo-horizontal.svg')}</a>
  <button class="btn-s" id="menu" aria-expanded="false" aria-controls="nav">Menu</button>
  <nav class="folios" id="nav" aria-label="Folios">
   <ol>
    ${items}
    <li><a href="${BASE}docs/readme/" class="apx"${docsCur}><span>A</span>Docs</a></li>
   </ol>
  </nav>
  <button class="btn-s" id="theme" aria-label="Switch between light and dark theme">Theme</button>
 </div>
 <div class="strip"><div class="wrap"><span class="path">${esc(path)}</span>${kind ? `<span>${kind} <b>${no}</b> of <b>${of}</b></span>` : ''}<span>${esc(name)}</span><span>Daybook of peepless <b>${esc(VERSION)}</b></span><span>Days kept in UTC</span></div></div>
</header>`
}

function footer(): string {
  const pages = FOLIOS.map(([, p, n]) => `<li><a href="${BASE}${p}">${n}</a></li>`).join('')
  const docs = DOCS.map(([id, , n]) => `<li><a href="${BASE}docs/${id}/">${n}</a></li>`).join('')
  return `<footer>
 <div class="wrap">
  <div class="fgrid">
   <div><a class="mark" href="${BASE}" aria-label="Peepless home">${svg('mark.svg')}</a><p class="muted foot-tag">Analytics that doesn't peep. Daily totals only, in your own database.</p></div>
   <div><h2 class="h4">Pages</h2><ul>${pages}</ul></div>
   <div><h2 class="h4">Docs</h2><ul>${docs}</ul></div>
   <div><h2 class="h4">Project</h2><ul><li><a href="${GH}">Source on GitHub</a></li><li><a href="https://www.npmjs.com/package/peepless">peepless on npm</a></li><li><a href="${GH}/issues">Report an issue</a></li><li><a href="https://ko-fi.com/mtblck">Tip on Ko-fi</a></li><li><a href="${GH}/blob/main/LICENSE">License (MIT)</a></li></ul></div>
  </div>
  <div class="credit"><span>Made by Matt Black: <a href="https://mattblack.space/">see more of my work</a></span><span>The code is MIT licensed, the name and logo are not.</span></div>
  <p class="credit-js muted">The demo, the slips and the charts need JavaScript. The rest of the site doesn't.</p>
 </div>
</footer>`
}

const VERSION = JSON.parse(read('package.json')).version as string

function docBody(id: string): { body: string; name: string; letter: string; file: string } {
  const i = DOCS.findIndex((d) => d[0] === id)
  if (i < 0) throw new Error(`pages: no doc "${id}"`)
  const [, file, name, note] = DOCS[i]
  const { html, toc } = renderDoc(file)
  const nav = DOCS.map(([d, , n], j) => `<li><a href="${BASE}docs/${d}/"${d === id ? ' aria-current="page"' : ''}><b>${LETTERS[j]}</b>${n}</a></li>`).join('')
  const tocHtml = toc.map(([h, t]) => `<li><a href="#${h}">${t}</a></li>`).join('')
  const prev = i > 0 ? `← <a href="${BASE}docs/${DOCS[i - 1][0]}/">${LETTERS[i - 1]} · ${DOCS[i - 1][2]}</a>` : ''
  const next = i < DOCS.length - 1 ? `<a href="${BASE}docs/${DOCS[i + 1][0]}/">${LETTERS[i + 1]} · ${DOCS[i + 1][2]}</a> →` : ''
  const body = `<section class="wrap sheet" aria-label="${esc(name)}">
 <div class="entry"><div class="ref">${LETTERS[i]}</div><div class="body">
  <div class="doc-head"><span class="eyebrow">Appendix ${LETTERS[i]} · rendered from ${file}</span><span class="src"><a href="${GH}/blob/main/${file}">${file} on GitHub</a></span></div>
  <div class="doc-grid">
   <nav class="doc-side" aria-label="Appendices">
    <h2 class="h4">Appendices</h2>
    <ol>${nav}</ol>
    ${toc.length ? `<div class="toc"><h2 class="h4">On this page</h2><ul>${tocHtml}</ul></div>` : ''}
   </nav>
   <article class="md">${note ? `<p class="muted doc-note">${note}</p>` : ''}${html}<div class="doc-foot"><span>${prev}</span><span>${next}</span></div></article>
  </div>
 </div></div>
</section>`
  return { body, name, letter: LETTERS[i], file }
}

function page(html: string, filename: string): string {
  const m = html.match(/^\s*<!--(page|doc) (\{.*?\})-->\s*/s)
  if (!m) throw new Error(`pages: ${relative(SITE, filename)} has no <!--page {...}--> line`)
  const meta = JSON.parse(m[2]) as Meta
  let body = html.slice(m[0].length)
  let current = meta.id
  let title: string, path: string, kind = '', no = '', of = '', name: string
  let description = meta.description ?? ''
  if (m[1] === 'doc') {
    const d = docBody(meta.id)
    body = d.body
    current = 'docs'
    title = `${d.name} · Peepless`
    path = `${BASE}docs/${meta.id}/`
    kind = 'Appendix'
    no = d.letter
    of = LETTERS[DOCS.length - 1]
    name = d.name
    description ||= `Peepless's ${d.file}, rendered from the repository.`
  } else {
    const i = FOLIOS.findIndex((f) => f[0] === meta.id)
    const f = FOLIOS[i]
    name = f ? f[2] : (meta.title ?? 'Peepless')
    title = meta.id === 'home' ? "Peepless: analytics that doesn't peep" : `${meta.title ?? name} · Peepless`
    path = f ? BASE + f[1] : BASE
    if (f) {
      kind = 'Folio'
      no = String(i + 1)
      of = String(FOLIOS.length)
    }
  }
  body = generated(readmeQuotes(includes(body))).replace('<!--sources-->', sourceRows())
  const url = ORIGIN + path
  const main = relative(dirname(filename), resolve(SITE, 'src/main.ts')).split('\\').join('/')
  return `<!doctype html>
<html lang="en-US">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>${esc(title)}</title>
<meta name="description" content="${esc(description)}">
${meta.id === '404' ? '<meta name="robots" content="noindex">' : `<link rel="canonical" href="${url}">`}
<meta name="color-scheme" content="light dark">
<meta name="theme-color" content="#F6F1E7" media="(prefers-color-scheme: light)">
<meta name="theme-color" content="#1A1411" media="(prefers-color-scheme: dark)">
<link rel="icon" href="${BASE}favicon.svg" type="image/svg+xml">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Peepless">
<meta property="og:title" content="${esc(title)}">
<meta property="og:description" content="${esc(description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${ORIGIN}${BASE}og-image.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:image:alt" content="The Peepless logo: a closed eye in a ring, and the wordmark peepless.">
<meta name="twitter:card" content="summary_large_image">
<script vite-ignore src="${BASE}theme.js"></script>
<script type="module" src="${main}"></script>
</head>
<body data-page="${esc(current)}">
${header(current, path, kind, no, of, name)}
<main id="main" tabindex="-1">
${body.trim()}
</main>
${footer()}
</body>
</html>
`
}

/** Every page stub: pages/**\/index.html, plus pages/404.html. */
export function pageInputs(dir = resolve(SITE, 'pages')): Record<string, string> {
  const out: Record<string, string> = {}
  const walk = (d: string) => {
    for (const f of readdirSync(d)) {
      const p = join(d, f)
      if (statSync(p).isDirectory()) walk(p)
      else if (f === 'index.html' || f === '404.html') out[relative(dir, p).replace(/\.html$/, '').split('\\').join('/') || 'index'] = p
    }
  }
  walk(dir)
  return out
}

export function pages(): Plugin {
  let outDir = ''
  return {
    name: 'peepless-pages',
    configResolved(c) {
      outDir = c.build.outDir
    },
    transformIndexHtml: { order: 'pre', handler: (html, ctx) => page(html, ctx.filename) },
    // Vercel serves its 404 page from the output root, one level above the site.
    writeBundle() {
      copyFileSync(join(outDir, '404.html'), resolve(outDir, '../../404.html'))
    },
  }
}
