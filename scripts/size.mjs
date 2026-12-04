// Keeps the client small: fails when the drop-in script grows past its budget.
import { readFileSync } from 'node:fs'
import { gzipSync } from 'node:zlib'

const BUDGET = 2048
const file = new URL('../dist/tallyjar.js', import.meta.url)
const size = gzipSync(readFileSync(file)).length
console.log(`dist/tallyjar.js: ${size} bytes gzipped (budget ${BUDGET})`)
if (size > BUDGET) process.exit(1)
