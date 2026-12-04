// Every public name, checked against the committed list in scripts/exports.txt, so adding
// or removing an export shows up in a PR's diff instead of by accident. Whatever is
// exported at 1.0 is covered by semver. After a deliberate change: npm run exports -- --update
import { readFileSync, writeFileSync } from 'node:fs'

const root = new URL('../', import.meta.url)
const pkg = JSON.parse(readFileSync(new URL('package.json', root), 'utf8'))
const lines = []

for (const [sub, target] of Object.entries(pkg.exports)) {
  if (typeof target === 'string') {
    lines.push(`${pkg.name}${sub.slice(1)}  (file)`)
    continue
  }
  const name = pkg.name + sub.slice(1)
  const dts = readFileSync(new URL(target.types, root), 'utf8')
  const typed = new Set()
  for (const m of dts.matchAll(/^export (?:declare )?(?:function|const|let|class|interface|type|enum) (\w+)/gm)) typed.add(m[1])
  for (const m of dts.matchAll(/^export (?:type )?\{([^}]*)\}/gm))
    for (const part of m[1].split(',')) {
      const id = part.trim().replace(/^type\s+/, '').split(/\s+as\s+/).pop()
      if (id) typed.add(id)
    }
  const values = new Set(Object.keys(await import(new URL(target.import, root).href)))
  for (const v of values) if (!typed.has(v)) throw new Error(`${name}: ${v} is exported at runtime but missing from ${target.types}`)
  for (const n of [...typed].sort()) lines.push(`${name}  ${n}${values.has(n) ? '' : '  (type)'}`)
}

const file = new URL('scripts/exports.txt', root)
const now = lines.join('\n') + '\n'
if (process.argv.includes('--update')) {
  writeFileSync(file, now)
  console.log('scripts/exports.txt updated')
} else {
  let was = ''
  try {
    was = readFileSync(file, 'utf8')
  } catch {}
  if (was !== now) {
    const a = new Set(was.split('\n')), b = new Set(now.split('\n'))
    for (const l of b) if (l && !a.has(l)) console.error(`+ ${l}`)
    for (const l of a) if (l && !b.has(l)) console.error(`- ${l}`)
    console.error('The public exports changed. If that is meant, run `npm run exports -- --update` and commit scripts/exports.txt.')
    process.exit(1)
  }
  console.log(`public exports match scripts/exports.txt (${lines.length} names)`)
}
