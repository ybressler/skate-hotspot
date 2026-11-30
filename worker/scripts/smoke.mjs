#!/usr/bin/env node
// End-to-end check of the collection server: submit → count → list → outcomes → withdraw.
//
//   node scripts/smoke.mjs --local        runs `wrangler dev` with a local D1 and checks it
//   SMOKE_URL=https://… node scripts/smoke.mjs   checks a deployed Worker as https://skaterpain.com would
//
// The submission is the app's fictional example skater, with the note "smoke test — delete".
// It is withdrawn at the end, so a passing run leaves nothing behind.
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { readFileSync } from 'node:fs'

const here = new URL('..', import.meta.url)
const local = process.argv.includes('--local')
const PORT = 8799
const base = local ? `http://127.0.0.1:${PORT}` : process.env.SMOKE_URL?.replace(/\/+$/, '')
const origin = local ? 'http://localhost:5173' : 'https://skaterpain.com'
if (!base) {
  console.error('Set SMOKE_URL, or pass --local.')
  process.exit(2)
}

const submission = JSON.parse(readFileSync(new URL('scripts/smoke-submission.json', here), 'utf8'))
const contributor = 'c_' + randomBytes(12).toString('hex')
let dev

async function main() {
  if (local) {
    const migrate = spawnSync('npx', ['wrangler', 'd1', 'migrations', 'apply', 'skaterpain', '--local'], { cwd: here, stdio: 'inherit', env: { ...process.env, CI: '1' } })
    if (migrate.status !== 0) throw new Error('local migration failed')
    dev = spawn('npx', ['wrangler', 'dev', '--port', String(PORT), '--ip', '127.0.0.1', '--var', 'DEV_ALLOW_LOCALHOST:true'], { cwd: here, stdio: 'ignore', detached: true })
    await waitFor(`${base}/stats`)
  }

  const call = (method, path, body, extra = {}) =>
    fetch(base + path, {
      method,
      headers: { origin, 'content-type': 'application/json', ...extra },
      body: body === undefined ? undefined : JSON.stringify(body),
    })

  const check = (label, ok, detail = '') => {
    console.log(`${ok ? 'ok  ' : 'FAIL'} ${label}${detail ? `  (${detail})` : ''}`)
    if (!ok) process.exitCode = 1
  }

  const before = await (await call('GET', '/stats')).json()

  const created = await call('POST', '/submissions', { contributor, submission })
  const { id } = await created.json()
  check('submit', created.status === 201 && /^s_[0-9a-f]{16}$/.test(id), `status ${created.status}`)
  check('CORS header for the site', created.headers.get('access-control-allow-origin') === origin)

  const after = await (await call('GET', '/stats')).json()
  check('count went up', after.submissions === before.submissions + 1, `${before.submissions} → ${after.submissions}`)

  const mine = await (await call('GET', `/submissions?contributor=${contributor}`)).json()
  check('listed for its contributor', mine.entries?.length === 1 && mine.entries[0].id === id)

  const stranger = 'c_' + randomBytes(12).toString('hex')
  check('hidden from others', (await (await call('GET', `/submissions?contributor=${stranger}`)).json()).entries?.length === 0)
  check('others cannot withdraw it', (await call('DELETE', `/submissions/${id}?contributor=${stranger}`)).status === 404)

  check('outcomes saved', (await call('PUT', `/submissions/${id}/outcomes`, { contributor, outcomes: [] })).status === 204)
  check('withdrawn', (await call('DELETE', `/submissions/${id}?contributor=${contributor}`)).status === 204)
  check('gone', (await (await call('GET', `/submissions?contributor=${contributor}`)).json()).entries?.length === 0)
  const end = await (await call('GET', '/stats')).json()
  check('count back to where it was', end.submissions === before.submissions, String(end.submissions))

  const evil = await fetch(`${base}/submissions`, { method: 'OPTIONS', headers: { origin: 'https://evil.example', 'access-control-request-method': 'POST' } })
  check('other sites refused', evil.status === 403)
  check('requests without an origin refused', (await fetch(`${base}/stats`)).status === 403)
}

async function waitFor(url) {
  for (let i = 0; i < 60; i++) {
    try {
      const res = await fetch(url, { headers: { origin } })
      if (res.status < 500) return
    } catch {
      // not up yet
    }
    await new Promise((r) => setTimeout(r, 500))
  }
  throw new Error('wrangler dev did not start')
}

main()
  .catch((e) => {
    console.error(e.message)
    process.exitCode = 1
  })
  .finally(() => {
    if (dev) process.kill(-dev.pid)
  })
