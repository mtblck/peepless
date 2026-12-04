// The reference folio, generated: the HTTP half from openapi.yaml and the functions from the
// package's own source (each export in scripts/exports.txt, with its doc comment and its
// declaration). Neither half is written by hand, so neither can drift from the code.
import { readdirSync, readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { Marked } from 'marked'
import { parse } from 'yaml'

type Obj = Record<string, any>

const esc = (s: string) => s.replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]!)
const md = new Marked({ gfm: true })
const block = (s = '') => (s.trim() ? (md.parse(s.trim()) as string) : '')
const inline = (s = '') => md.parseInline(s.trim().replace(/\s*\n\s*/g, ' ')) as string

// ---- HTTP, from openapi.yaml -----------------------------------------------------------

function deref(spec: Obj, o: Obj | undefined): Obj | undefined {
  if (!o?.$ref) return o
  return deref(spec, (o.$ref as string).replace(/^#\//, '').split('/').reduce((a: Obj, k: string) => a?.[k], spec))
}

const typeOf = (s: Obj): string =>
  s.const !== undefined ? `${s.type} (always ${JSON.stringify(s.const)})` : s.type === 'array' ? `${typeOf(s.items ?? {})}[]` : s.$ref ? s.$ref.split('/').pop() : (s.type ?? 'object')

function fields(spec: Obj, schema: Obj): string {
  const s = deref(spec, schema)!
  const req = new Set<string>(s.required ?? [])
  const rows = Object.entries<Obj>(s.properties ?? {}).map(([name, p]) => {
    const d = deref(spec, p)!
    const limits = [d.pattern && `matches <code>${esc(d.pattern)}</code>`, d.maxLength && `at most ${d.maxLength} characters`].filter(Boolean).join(', ')
    return `<tr><td data-l="Field" class="code">${name}</td><td data-l="Type">${esc(typeOf(p))}</td><td data-l="Required">${req.has(name) ? 'Yes' : 'No'}</td><td data-l="Meaning">${inline(d.description ?? p.description ?? '')}${limits ? ` <span class="muted">(${limits})</span>` : ''}</td></tr>`
  })
  return `<div class="scroll"><table class="spec stack"><thead><tr><th>Field</th><th>Type</th><th>Required</th><th>Meaning</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`
}

const st = (code: string) => `<span class="st ${code < '300' ? 'ok' : 'no'}">${code}</span>`

function responses(op: Obj): string {
  const rows = Object.entries<Obj>(op.responses ?? {}).map(([code, r]) => `<tr><td data-l="Status">${st(code)}</td><td data-l="When">${inline(r.description)}</td></tr>`)
  return `<h3>Responses</h3><div class="scroll"><table class="spec stack"><thead><tr><th>Status</th><th>When</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`
}

const json = (v: unknown) => (typeof v === 'string' ? v : JSON.stringify(v))

/** The beacon's examples: what was sent and what it became, each one replayed by src/openapi.test.ts. */
function beaconExamples(examples: Obj): string {
  const rows = Object.values<Obj>(examples).map((e) => {
    const headers = Object.entries<string>(e['x-headers'] ?? {}).map(([k, v]) => `<br><span class="muted">${esc(k)}: ${esc(v)}</span>`).join('')
    const counters = (e['x-expect']?.counters ?? []) as string[]
    return `<tr><td data-l="Example">${inline(e.summary)}</td><td data-l="Body" class="code w">${esc(json(e.value))}${headers}</td><td data-l="Answer">${st(String(e['x-expect']?.status))}</td><td data-l="Counted" class="code w">${counters.length ? counters.map(esc).join('<br>') : '<span class="muted">nothing</span>'}</td></tr>`
  })
  return `<h3>Examples</h3><p class="muted">Each row is sent to the real handler by <code>src/openapi.test.ts</code> on every check, and must answer this status and count exactly these counters.</p><div class="scroll"><table class="spec stack"><thead><tr><th>Example</th><th>Body</th><th>Answer</th><th>Counted</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`
}

function statsExamples(examples: Obj): string {
  const rows = Object.values<Obj>(examples).map((e) => `<tr><td data-l="Example">${inline(e.summary)}</td><td data-l="Query" class="code w">${esc(e.query ?? '')}</td><td data-l="Answer">${st(String(e.expect?.status))}</td></tr>`)
  return `<h3>Examples</h3><p class="muted">Replayed against the real handler by <code>src/openapi.test.ts</code>.</p><div class="scroll"><table class="spec stack"><thead><tr><th>Example</th><th>Query</th><th>Answer</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`
}

function params(op: Obj): string {
  const ps = (op.parameters ?? []) as Obj[]
  if (!ps.length) return ''
  const rows = ps.map((p) => `<tr><td data-l="Name" class="code">${esc(p.name)}</td><td data-l="In">${p.in}</td><td data-l="Required">${p.required ? 'Yes' : 'No'}</td><td data-l="Meaning">${inline(p.description ?? '')}${p.example ? ` <span class="muted">e.g. <code>${esc(String(p.example))}</code></span>` : ''}</td></tr>`)
  return `<h3>Parameters</h3><div class="scroll"><table class="spec stack"><thead><tr><th>Name</th><th>In</th><th>Required</th><th>Meaning</th></tr></thead><tbody>${rows.join('')}</tbody></table></div>`
}

export function httpReference(repo: string, firstRef: number): string {
  const spec = parse(readFileSync(resolve(repo, 'openapi.yaml'), 'utf8')) as Obj
  let n = firstRef
  const out: string[] = []
  for (const [path, item] of Object.entries<Obj>(spec.paths)) {
    for (const method of ['get', 'put', 'post', 'patch', 'delete', 'head', 'options'] as const) {
      const op = item[method]
      if (!op) continue
      const body = op.requestBody?.content?.['text/plain'] ?? op.requestBody?.content?.['application/json']
      const parts = [
        `<div class="sig"><h3 id="${op.operationId ?? `${method}-${path.replace(/[^a-z0-9]+/gi, '-')}`}">${method.toUpperCase()} ${esc(path)}</h3><span class="muted">${esc(op.summary)}</span></div>`,
        block(op.description),
        method === 'options' ? '' : block(item.description),
        ...((op.security ?? []) as Obj[]).flatMap((req) =>
          Object.keys(req).map((k) => {
            const sch = spec.components?.securitySchemes?.[k] ?? {}
            const how = sch.scheme === 'bearer' ? 'Send <code>Authorization: Bearer &lt;token&gt;</code>.' : `Needs <code>${esc(k)}</code>.`
            return `<p>${how} ${inline(sch.description ?? '')}</p>`
          }),
        ),
        params(op),
        body ? `<h3>Body</h3>${block(deref(spec, body.schema)!.description)}${fields(spec, body.schema)}` : '',
        responses(op),
        body?.examples ? beaconExamples(body.examples) : '',
        op['x-examples'] ? statsExamples(op['x-examples']) : '',
      ]
      const ok = op.responses?.['200']?.content?.['application/json']
      if (ok?.example) {
        // The schema's own fields: a plain object, or the last part of an allOf (Stats = range + Summary).
        const schema = deref(spec, ok.schema) ?? {}
        const body = schema.allOf ? schema.allOf[schema.allOf.length - 1] : schema
        parts.push(`<h3>A 200, exactly</h3><pre>${esc(JSON.stringify(ok.example, null, 2))}</pre>${deref(spec, body)?.properties ? fields(spec, body) : ''}`)
      }
      out.push(`<div class="entry"><div class="ref">4.${n++}</div><div class="body">${parts.filter(Boolean).join('\n')}</div></div>`)
    }
  }
  return out.join('\n')
}

// ---- Functions, from the source ----------------------------------------------------------

const ENTRIES: Record<string, string> = { peepless: 'src/index.ts', 'peepless/server': 'src/server.ts', 'peepless/testing': 'src/testing.ts' }
/** Every source file but tests: where an exported name may be declared. */
function sources(repo: string, dir = 'src'): string[] {
  return readdirSync(resolve(repo, dir), { withFileTypes: true }).flatMap((e) =>
    e.isDirectory() ? sources(repo, `${dir}/${e.name}`) : /\.ts$/.test(e.name) && !/\.(test|d)\.ts$/.test(e.name) ? [`${dir}/${e.name}`] : [],
  )
}

interface Decl {
  name: string
  kind: 'function' | 'interface' | 'type' | 'const' | 'class' | 'enum'
  doc: string
  code: string
}

/** The doc comment just above line i, as plain text, or "". */
function docAbove(lines: string[], i: number): string {
  if (!lines[i - 1]?.trim().endsWith('*/')) return ''
  let a = i - 1
  while (a > 0 && !lines[a].trim().startsWith('/**')) a--
  const text = lines
    .slice(a, i)
    .map((l) => l.replace(/^\s*\/\*\*\s?|\s?\*\/\s*$|^\s*\*(?: |$)/g, ''))
    .join('\n')
    .trim()
  // Lines indented two spaces in a doc comment are an example: show them as code.
  return text.replace(/(?:^ {2}.*(?:\n|$))+/gm, (code) => `\n\`\`\`ts\n${code.replace(/^ {2}/gm, '').trimEnd()}\n\`\`\`\n`)
}

/**
 * Walks `text` from the start with bracket depth (quotes and comments skipped, the > of => not
 * counted) and
 * returns the index where `stop` first says so, or the text's length.
 */
function scan(text: string, stop: (c: string, i: number, depth: number) => boolean): number {
  let d = 0
  let quote = ''
  for (let i = 0; i < text.length; i++) {
    const c = text[i]
    if (quote) {
      if (c === '\\') i++
      else if (c === quote) quote = ''
      continue
    }
    // Comments are skipped whole: an apostrophe in one isn't a quote.
    if (c === '/' && text[i + 1] === '/') {
      i = text.indexOf('\n', i) < 0 ? text.length : text.indexOf('\n', i) - 1
      continue
    }
    if (c === '/' && text[i + 1] === '*') {
      i = text.indexOf('*/', i + 2) < 0 ? text.length : text.indexOf('*/', i + 2) + 1
      continue
    }
    if (c === "'" || c === '"' || c === '`') {
      quote = c
      continue
    }
    if (stop(c, i, d)) return i
    if ('{([<'.includes(c)) d++
    else if (')}]'.includes(c) || (c === '>' && text[i - 1] !== '=')) d--
  }
  return text.length
}

const DECL = '(?:declare )?(?:async )?(?:abstract )?(function|interface|type|const|let|class|enum)'

function find(repo: string, name: string): Decl {
  for (const file of sources(repo)) {
    const lines = readFileSync(resolve(repo, file), 'utf8').split('\n')
    const i = lines.findIndex((l) => new RegExp(`^export ${DECL} ${name}\\b`).test(l))
    if (i < 0) continue
    const raw = lines[i].match(new RegExp(`^export ${DECL}`))![1]
    const kind = (raw === 'let' ? 'const' : raw) as Decl['kind']
    const doc = docAbove(lines, i)
    const text = lines.slice(i).join('\n')
    let end: number
    if (kind === 'interface' || kind === 'class' || kind === 'enum') {
      // Through the brace that closes the body.
      const open = scan(text, (c, _i, d) => c === '{' && d === 0)
      end = scan(text, (c, j, d) => j > open && c === '}' && d === 1) + 1
    } else if (kind === 'function') {
      // The signature: up to the body's brace (after the parameters), or a ; for a declaration.
      let params = false
      // The body's brace ends its line, or follows the ) or a plain return type; a { inside a
      // return type (`Store & { totals: ... }`) does neither.
      end = scan(text, (c, j, d) => {
        if (c === '(' && d === 0) params = true
        if (d !== 0) return false
        if (c === ';') return true
        if (!params || c !== '{') return false
        const before = text.slice(0, j)
        return /^[ \t]*\n/.test(text.slice(j + 1)) || /\)\s*$/.test(before) || /\)\s*:\s*[\w.$]+(<[^{}]*>)?(\[\])?\s*$/.test(before)
      })
    } else if (kind === 'type') {
      // Up to a ; or a line break at depth 0 that doesn't continue the type.
      end = scan(text, (c, j, d) => d === 0 && (c === ';' || (c === '\n' && !/[=|&]\s*$/.test(text.slice(0, j)) && !/^\s*[|&]/.test(text.slice(j + 1)))))
    } else {
      // A const: an arrow function's signature, else its name and type.
      const eq = scan(text, (c, j, d) => d === 0 && c === '=' && text[j + 1] !== '>')
      const rest = text.slice(eq + 1)
      const arrow = scan(rest, (c, j, d) => d === 0 && c === '=' && rest[j + 1] === '>')
      const head = text.slice(0, eq).trimEnd()
      const fn = /^\s*(async\s+)?(<[^>]*>\s*)?\(/.test(rest) && arrow < rest.length
      end = -1
      const code = fn ? `${head}: ${rest.slice(0, arrow).trim().replace(/^async\s+/, '').replace(/\)\s*:\s*/, ') => ')}` : head
      return { name, kind, doc, code: code.replace(/^export (declare )?(async )?/, (_m, _d, a) => a ?? '') }
    }
    const code = text.slice(0, end).trimEnd().replace(/\s*\{$/, '')
    return { name, kind, doc, code: code.replace(/^export (declare )?(async )?/, (_m, _d, a) => a ?? '') }
  }
  throw new Error(`reference: no declaration of ${name} under src/ (export function, interface, type, const, let, class or enum)`)
}

/** Dims // comments and doc comments in a code block. */
const dim = (code: string) =>
  esc(code)
    .split('\n')
    .map((l) => (/^\s*(\/\/|\/\*\*|\*)/.test(l) ? `<span class="c">${l}</span>` : l.replace(/(\s)(\/\/.*)$/, '$1<span class="c">$2</span>')))
    .join('\n')

export function functionReference(repo: string, firstRef: number): string {
  const exports = readFileSync(resolve(repo, 'scripts/exports.txt'), 'utf8').trim().split('\n').map((l) => l.split(/\s+/))
  let n = firstRef
  return Object.keys(ENTRIES)
    .map((entry) => {
      const names = exports.filter(([e, , t]) => e === entry && t !== '(file)').map(([, name]) => name)
      const decls = names.map((name) => find(repo, name))
      // Functions first, in the order you'd meet them; then the types they take.
      const order = (d: Decl) => (d.kind === 'function' || d.kind === 'const' ? 0 : d.kind === 'class' ? 1 : 2)
      const items = decls
        .sort((a, b) => order(a) - order(b))
        .map((d) => {
          const title = d.kind === 'function' || (d.kind === 'const' && d.code.includes('=>')) ? `${d.name}()` : d.name
          const sig = `<div class="sig"><h3 id="${entry.replace('/', '-')}-${d.name}">${esc(title)}</h3><span class="muted">${d.kind === 'interface' || d.kind === 'type' ? 'type' : d.kind === 'class' || d.kind === 'enum' ? d.kind : d.kind === 'const' && !d.code.includes('=>') ? 'value' : 'function'}</span></div>`
          return `${sig}<pre>${dim(d.code)}</pre>${block(d.doc.replace(/\n(?=\s)/g, '\n'))}`
        })
        .join('\n')
      return `<div class="entry"><div class="ref">4.${n++}</div><div class="body"><h2>Functions: <code>${entry}</code></h2><p class="muted">From <code>${ENTRIES[entry]}</code> and the modules it re-exports, read at build time.</p>${items}</div></div>`
    })
    .join('\n')
}
