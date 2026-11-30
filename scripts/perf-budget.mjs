#!/usr/bin/env node
/**
 * Size budget for the public build. Run `npm run build:pages` first, then
 * `npm run perf:budget` (CI does both). Fails when what a first visit downloads grows past
 * its budget, or when three.js stops loading on demand and lands in the first load.
 *
 * Budgets sit about 10% above the sizes when they were set. Raise one on purpose, in the
 * same commit as the reason. Dependency-free on purpose, like check-repo-safety.mjs.
 */
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { join } from 'node:path'
import { gzipSync } from 'node:zlib'

const DIST = process.argv[2] ?? 'dist'
const KiB = 1024
const BUDGET = {
  firstJs: 125 * KiB, // gzip; 113.7 KiB on 2026-11-30
  firstCss: 7.5 * KiB, // gzip; 6.7 KiB
  three: 166 * KiB, // gzip, loaded on demand; 150.5 KiB
  fonts: 168 * KiB, // woff2 is already compressed; 152 KiB
}

const html = join(DIST, 'index.html')
if (!existsSync(html)) {
  console.error(`No ${html}. Run \`npm run build:pages\` first.`)
  process.exit(1)
}
const assets = join(DIST, 'assets')
const files = readdirSync(assets)
const read = (name) => readFileSync(join(assets, name))
const gz = (name) => gzipSync(read(name), { level: 9 }).length

// What the page asks for up front: its module scripts, module preloads and stylesheets.
const page = readFileSync(html, 'utf8')
const linked = (pattern) => [...page.matchAll(pattern)].map((m) => m[1].split('/').pop())
const entry = linked(/<script[^>]+type="module"[^>]+src="([^"]+\.js)"/g)
const preloads = linked(/<link[^>]+rel="modulepreload"[^>]+href="([^"]+\.js)"/g)
const css = linked(/<link[^>]+rel="stylesheet"[^>]+href="([^"]+\.css)"/g)

// Follow static imports (`import … from "./x.js"`, `import "./x.js"`); `import("./x.js")` is on demand.
const firstLoad = new Set()
const queue = [...entry, ...preloads]
while (queue.length) {
  const name = queue.pop()
  if (firstLoad.has(name)) continue
  firstLoad.add(name)
  for (const m of read(name).toString().matchAll(/\b(?:from|import)\s*["']\.\/([\w.-]+\.js)["']/g)) queue.push(m[1])
}

const three = files.filter((f) => f.endsWith('.js') && read(f).includes('THREE.WebGLRenderer'))
const fonts = files.filter((f) => f.endsWith('.woff2'))
const sum = (names, size) => names.reduce((total, n) => total + size(n), 0)

const rows = [
  [`first-load JS (${firstLoad.size} file${firstLoad.size === 1 ? '' : 's'}, gzip)`, sum([...firstLoad], gz), BUDGET.firstJs],
  [`first-load CSS (${css.length} file${css.length === 1 ? '' : 's'}, gzip)`, sum(css, gz), BUDGET.firstCss],
  ['three.js, on demand (gzip)', sum(three, gz), BUDGET.three],
  [`fonts (${fonts.length} woff2)`, sum(fonts, (n) => read(n).length), BUDGET.fonts],
]
const problems = rows.filter(([, size, budget]) => size > budget).map(([what, size, budget]) => `${what} is ${kib(size)}, over its ${kib(budget)} budget`)
if (!three.length) problems.push('no three.js chunk found (the check looks for "THREE.WebGLRenderer"); the 3D views may be broken or the check needs updating')
const leaked = three.filter((f) => firstLoad.has(f))
if (leaked.length) problems.push(`three.js (${leaked.join(', ')}) is in the first load; import it only from lazily loaded modules`)

const width = Math.max(...rows.map(([what]) => what.length))
console.log(`${'Size budget'.padEnd(width)}  ${'size'.padStart(10)}  ${'budget'.padStart(10)}`)
for (const [what, size, budget] of rows) console.log(`${what.padEnd(width)}  ${kib(size).padStart(10)}  ${kib(budget).padStart(10)}  ${size > budget ? 'OVER' : 'ok'}`)
console.log(`${'three.js loads on demand only'.padEnd(width)}  ${(leaked.length || !three.length ? 'NO' : 'ok').padStart(10)}`)

if (problems.length) {
  console.error(`\nSize budget failed:\n- ${problems.join('\n- ')}`)
  process.exit(1)
}

function kib(bytes) {
  return `${(bytes / KiB).toFixed(1)} KiB`
}
