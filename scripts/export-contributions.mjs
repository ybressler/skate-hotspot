#!/usr/bin/env node
// Downloads every contribution from the live collection database into data-exports/
// (gitignored): the same JSON shape the app's "Export JSON" button makes, plus a CSV
// with one row per submission for spreadsheets.
//
//   npm run export
//
// Needs `npx wrangler login` on this machine. Never commit what this writes (CLAUDE.md rule 2).
import { execFileSync } from 'node:child_process'
import { mkdirSync, writeFileSync } from 'node:fs'

const raw = execFileSync(
  'npx',
  ['wrangler', 'd1', 'execute', 'skaterpain', '--remote', '--json', '--command', 'SELECT id, body FROM submissions ORDER BY rowid'],
  { cwd: new URL('../worker/', import.meta.url), encoding: 'utf8', maxBuffer: 512 * 1024 * 1024, stdio: ['ignore', 'pipe', 'inherit'] },
)
const [{ results }] = JSON.parse(raw.slice(raw.indexOf('[')))
const stored = results.map((r) => ({ id: r.id, submission: JSON.parse(r.body) }))

const month = new Date().toISOString().slice(0, 7)
const dir = new URL('../data-exports/', import.meta.url)
mkdirSync(dir, { recursive: true })

const exported = { format: 'skate-hotspot-contributions', schemaVersion: 2, exportedMonth: month, count: stored.length, submissions: stored }
writeFileSync(new URL(`skate-hotspot-contributions-${month}.json`, dir), JSON.stringify(exported, null, 2) + '\n')

// A pin is written as its nearest spot plus where it sits: zone:sensation:severity@u/v/h/view.
const pinAt = (p) => (p ? `@${p.u}/${p.v}/${p.h}/${p.view}` : '')
const marks = (foot) => (foot?.marks ?? []).map((m) => `${m.zone}:${m.sensation}:${m.severity}${pinAt(m.pin)}`).join(' ')
const top = (foot) => foot?.diagnosis?.topFindings?.[0]?.id ?? ''
const columns = {
  id: (e) => e.id,
  month: (e) => e.submission.createdMonth,
  rules: (e) => e.submission.knowledgeVersion,
  kind: (e) => e.submission.boot.kind,
  boot: (e) => e.submission.boot.model,
  size: (e) => e.submission.boot.size ?? '',
  wheels: (e) => e.submission.boot.wheels ?? '',
  left_marks: (e) => marks(e.submission.feet.L),
  right_marks: (e) => marks(e.submission.feet.R),
  left_top_finding: (e) => top(e.submission.feet.L),
  right_top_finding: (e) => top(e.submission.feet.R),
  causes: (e) => e.submission.why.causes.join(' '),
  outcomes: (e) => e.submission.outcomes.map((o) => `${o.actionId}:${o.side}:${o.result}`).join(' '),
  note: (e) => e.submission.why.note ?? '',
}
const lines = [Object.keys(columns).join(','), ...stored.map((e) => Object.values(columns).map((f) => cell(f(e))).join(','))]
writeFileSync(new URL(`skate-hotspot-contributions-${month}.csv`, dir), lines.join('\n') + '\n')

console.log(`Exported ${stored.length} contributions to data-exports/ (JSON and CSV). Don't commit them.`)

/** Quotes a CSV cell, and defuses text a spreadsheet would run as a formula. */
function cell(value) {
  let s = String(value)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`
  return /[",\n\r]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
}
