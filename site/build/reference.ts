// The reference folio, generated: the HTTP half from openapi.yaml and the functions from the
// package's own source (each export in scripts/exports.txt, with its doc comment and its
// declaration). Neither half is written by hand, so neither can drift from the code.
import { readFileSync } from 'node:fs'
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
    for (const method of ['get', 'post', 'options'] as const) {
      const op = item[method]
      if (!op) continue
      const body = op.requestBody?.content?.['text/plain'] ?? op.requestBody?.content?.['application/json']
      const parts = [
        `<div class="sig"><h3 id="${op.operationId}">${method.toUpperCase()} ${esc(path)}</h3><span class="muted">${esc(op.summary)}</span></div>`,
        block(op.description),
        method === 'options' ? '' : block(item.description),
        op.security ? `<p>Send <code>Authorization: Bearer &lt;token&gt;</code>. ${inline(spec.components.securitySchemes.statsToken.description)}</p>` : '',
        params(op),
        body ? `<h3>Body</h3>${block(deref(spec, body.schema)!.description)}${fields(spec, body.schema)}` : '',
        responses(op),
        body?.examples ? beaconExamples(body.examples) : '',
        op['x-examples'] ? statsExamples(op['x-examples']) : '',
      ]
      const ok = op.responses?.['200']?.content?.['application/json']
      if (ok?.example) parts.push(`<h3>A 200, exactly</h3><pre>${esc(JSON.stringify(ok.example, null, 2))}</pre>${fields(spec, deref(spec, ok.schema)!.allOf[1])}`)
      out.push(`<div class="entry"><div class="ref">4.${n++}</div><div class="body">${parts.filter(Boolean).join('\n')}</div></div>`)
    }
  }
  return out.join('\n')
}

// ---- Functions, from the source ----------------------------------------------------------

const ENTRIES: Record<string, string> = { peepless: 'src/index.ts', 'peepless/server': 'src/server.ts', 'peepless/testing': 'src/testing.ts' }
const SEARCH = ['src/index.ts', 'src/server.ts', 'src/testing.ts', 'src/internal/counters.ts', 'src/internal/guards.ts', 'src/internal/d1.ts', 'src/internal/postgres.ts']

interface Decl {
  name: string
  kind: 'function' | 'interface' | 'type' | 'const'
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

/** Open minus closed brackets, ignoring quoted text and the > of =>. */
function depth(s: string): number {
  let d = 0
  for (const c of s.replace(/'[^']*'|"[^"]*"/g, '').replace(/=>/g, '')) {
    if ('{([<'.includes(c)) d++
    else if (')}]>'.includes(c)) d--
  }
  return d
}

function find(repo: string, name: string): Decl {
  for (const file of SEARCH) {
    const lines = readFileSync(resolve(repo, file), 'utf8').split('\n')
    const i = lines.findIndex((l) => new RegExp(`^export (async )?(function|interface|type|const) ${name}\\b`).test(l))
    if (i < 0) continue
    const kind = lines[i].match(/^export (?:async )?(function|interface|type|const)/)![1] as Decl['kind']
    const doc = docAbove(lines, i)
    let code: string
    if (kind === 'interface') {
      const j = lines.findIndex((l, k) => k > i && l === '}')
      code = lines[i].endsWith('}') ? lines[i] : lines.slice(i, j + 1).join('\n')
    } else if (kind === 'function') {
      // The signature: up to the line whose `{` opens the body, with brackets balanced.
      let j = i
      let text = lines[i]
      while (!(text.trimEnd().endsWith('{') && depth(text.trimEnd().slice(0, -1)) === 0)) text += '\n' + lines[++j]
      code = text.trimEnd().slice(0, -1).trimEnd()
    } else if (kind === 'const') {
      const m = lines[i].match(/^(export const \w+)(: [^=]+)?\s*=\s*(\([^)]*\)(?::\s*[^=]+)?)\s*=>/)
      code = m ? `${m[1]}${m[2] ?? ''}: ${m[3].replace(/\):\s*/, ') => ')}` : lines[i].replace(/\s*=.*$/, '')
    } else {
      code = lines[i]
    }
    return { name, kind, doc, code: code.replace(/^export (async )?/, (_m, a) => a ?? '') }
  }
  throw new Error(`reference: no declaration of ${name} in ${SEARCH.join(', ')}`)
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
      const order = (d: Decl) => (d.kind === 'function' || d.kind === 'const' ? 0 : 1)
      const items = decls
        .sort((a, b) => order(a) - order(b))
        .map((d) => {
          const title = d.kind === 'function' || (d.kind === 'const' && d.code.includes('=>')) ? `${d.name}()` : d.name
          const sig = `<div class="sig"><h3 id="${entry.replace('/', '-')}-${d.name}">${esc(title)}</h3><span class="muted">${d.kind === 'interface' || d.kind === 'type' ? 'type' : d.kind === 'const' && !d.code.includes('=>') ? 'value' : 'function'}</span></div>`
          return `${sig}<pre>${dim(d.code)}</pre>${block(d.doc.replace(/\n(?=\s)/g, '\n'))}`
        })
        .join('\n')
      return `<div class="entry"><div class="ref">4.${n++}</div><div class="body"><h2>Functions: <code>${entry}</code></h2><p class="muted">From <code>${ENTRIES[entry]}</code> and the modules it re-exports, read at build time.</p>${items}</div></div>`
    })
    .join('\n')
}
