#!/usr/bin/env node
/**
 * Repo safety check (no dependencies). Fails if a file that should never be
 * committed is tracked or staged: env files, private keys, likely tokens, or an
 * export of contributors' data.
 *
 *   node scripts/check-repo-safety.mjs          # all tracked files (CI)
 *   node scripts/check-repo-safety.mjs --staged # staged files (pre-commit hook)
 */
import { execSync } from 'node:child_process'
import { readFileSync, statSync } from 'node:fs'

const staged = process.argv.includes('--staged')
const list = execSync(staged ? 'git diff --cached --name-only --diff-filter=ACMR' : 'git ls-files', { encoding: 'utf8' })
  .split('\n')
  .filter(Boolean)

const BAD_NAMES = [
  [/(^|\/)\.env(\.(?!example$)[^/]+)?$/, 'environment file'],
  [/\.(pem|key|p12|pfx)$/i, 'private key or certificate'],
  [/(^|\/)skate-hotspot-contributions[^/]*\.json$/i, 'export of contributed data'],
  [/(^|\/)(exports|data-exports)\//, 'data export folder'],
]

const BAD_CONTENT = [
  [/-----BEGIN [A-Z ]*PRIVATE KEY-----/, 'private key'],
  [/\bAKIA[0-9A-Z]{16}\b/, 'AWS access key'],
  [/\bgh[pousr]_[A-Za-z0-9]{36,}\b/, 'GitHub token'],
  [/\bsk-(ant-)?[A-Za-z0-9_-]{20,}\b/, 'API secret key'],
  [/\bxox[abpr]-[A-Za-z0-9-]{10,}\b/, 'Slack token'],
  [/"format"\s*:\s*"skate-hotspot-contributions"/, 'export of contributed data'],
]

const SKIP = [/^package-lock\.json$/, /^scripts\/check-repo-safety\.mjs$/, /\.(png|jpe?g|gif|webp|ico|woff2?)$/i]

const problems = []
for (const file of list) {
  for (const [re, what] of BAD_NAMES) if (re.test(file)) problems.push(`${file}: ${what}`)
  if (SKIP.some((re) => re.test(file))) continue
  let text
  try {
    if (statSync(file).size > 2_000_000) continue
    text = readFileSync(file, 'utf8')
  } catch {
    continue
  }
  for (const [re, what] of BAD_CONTENT) if (re.test(text)) problems.push(`${file}: looks like it contains a ${what}`)
}

if (problems.length) {
  console.error('Repo safety check failed. These must not be committed:\n')
  for (const p of problems) console.error(`  - ${p}`)
  console.error('\nRemove them from the commit (and rotate any real secret). See SECURITY.md.')
  process.exit(1)
}
console.log(`Repo safety check passed (${list.length} file${list.length === 1 ? '' : 's'}).`)
