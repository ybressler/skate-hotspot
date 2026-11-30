import { describe, expect, it } from 'vitest'
import { buildSubmission } from '../../src/data/build'
import { MAX_ENTRIES_PER_CONTRIBUTOR, type Submission } from '../../src/data/schema'
import { connectHttp } from '../../src/data/stores/http'
import { validateSubmission } from '../../src/data/validate'
import { EXAMPLE_SESSION } from '../../src/state/examples'
import smokeSubmission from '../scripts/smoke-submission.json?raw'
import { MAX_BODY_BYTES, canonical, handle, sha256, type Deps, type NewRow, type StoredRow, type SubmissionsDb } from './handler'

const SITE = 'https://skaterpain.com'
const BASE = 'https://collect.test'
const ALICE = 'c_' + 'a'.repeat(24)
const BOB = 'c_' + 'b'.repeat(24)

const submission = (): Submission =>
  buildSubmission(EXAMPLE_SESSION, {
    causes: ['frame'],
    note: 'Outside of the right foot after 20 minutes',
    outcomes: {},
    consent: { shareAnonymously: true, ageOver16: true, notMedical: true },
    now: new Date('2026-11-15T12:00:00Z'),
  })

class MemoryDb implements SubmissionsDb {
  rows: (NewRow & { order: number })[] = []
  fail = false
  private n = 0
  async count() {
    return this.rows.length
  }
  async listFor(hash: string, limit: number) {
    if (this.fail) throw new Error('D1_ERROR: database is locked at /secret/path')
    return this.rows.filter((r) => r.contributorHash === hash).slice(0, limit)
  }
  async get(id: string): Promise<StoredRow | null> {
    return this.rows.find((r) => r.id === id) ?? null
  }
  async insertIfUnder(row: NewRow, max: number) {
    if (this.rows.filter((r) => r.contributorHash === row.contributorHash).length >= max) return false
    this.rows.push({ ...row, order: this.n++ })
    return true
  }
  async updateBody(id: string, body: string) {
    const row = this.rows.find((r) => r.id === id)
    if (row) row.body = body
  }
  async remove(id: string) {
    this.rows = this.rows.filter((r) => r.id !== id)
  }
}

function setup(over: Partial<Deps> = {}) {
  const db = new MemoryDb()
  const keys: string[] = []
  const deps: Deps = {
    db,
    limit: async (_kind, key) => {
      keys.push(key)
      return true
    },
    allowedOrigin: SITE,
    allowLocalhost: false,
    now: () => new Date('2026-11-30T10:00:00Z'),
    ...over,
  }
  const send = (method: string, path: string, init: { body?: unknown; origin?: string | null; headers?: Record<string, string> } = {}) => {
    const headers: Record<string, string> = { 'cf-connecting-ip': '203.0.113.7', ...init.headers }
    if (init.origin !== null) headers.origin = init.origin ?? SITE
    if (init.body !== undefined) headers['content-type'] ??= 'application/json'
    const body = init.body === undefined ? undefined : typeof init.body === 'string' ? init.body : JSON.stringify(init.body)
    return handle(new Request(BASE + path, { method, headers, body }), deps)
  }
  // The app's real HTTP client, talking to the handler as the browser would (adding Origin).
  const client = () =>
    connectHttp(BASE, async (input, init) => {
      const headers = new Headers(init?.headers)
      headers.set('origin', SITE)
      return handle(new Request(String(input), { ...init, headers }), deps)
    })!
  return { db, deps, keys, send, client }
}

describe('the app’s own client against the server', () => {
  it('submits, lists, records outcomes and deletes', async () => {
    const { db, client } = setup()
    const store = client()
    const { id } = await store.submit(submission())
    expect(id).toMatch(/^s_[0-9a-f]{16}$/)

    const mine = await store.mine()
    expect(mine).toHaveLength(1)
    expect(mine[0].submission).toEqual(submission())

    const outcome = { actionId: 'frame-lateral:L', title: 'Shift the frame', side: 'R' as const, month: '2026-11', result: 'helped' as const }
    await store.setOutcomes(id, [outcome])
    expect((await store.mine())[0].submission.outcomes).toEqual([outcome])

    await store.remove(id)
    expect(await store.mine()).toEqual([])
    expect(db.rows).toEqual([])
  })

  it('stores a hash of the contributor token, never the token or the address', async () => {
    const { db, send } = setup()
    expect((await send('POST', '/submissions', { body: { contributor: ALICE, submission: submission() } })).status).toBe(201)
    const row = db.rows[0]
    expect(row.contributorHash).toBe(await sha256(ALICE))
    expect(JSON.stringify(row)).not.toContain(ALICE)
    expect(JSON.stringify(row)).not.toContain('203.0.113.7')
  })
})

describe('who may call it', () => {
  it('answers preflight for the site only', async () => {
    const { send } = setup()
    const ok = await send('OPTIONS', '/submissions', { headers: { 'access-control-request-method': 'POST' } })
    expect(ok.status).toBe(204)
    expect(ok.headers.get('access-control-allow-origin')).toBe(SITE)
    expect(ok.headers.get('access-control-allow-headers')).toBe('content-type')
    expect(ok.headers.get('access-control-allow-credentials')).toBeNull()

    const evil = await send('OPTIONS', '/submissions', { origin: 'https://evil.example', headers: { 'access-control-request-method': 'POST' } })
    expect(evil.status).toBe(403)
    expect(evil.headers.get('access-control-allow-origin')).toBeNull()
    expect((await send('OPTIONS', '/submissions', { headers: { 'access-control-request-method': 'PATCH' } })).status).toBe(403)
  })

  it('refuses other origins and requests with no origin', async () => {
    const { send } = setup()
    for (const origin of ['https://evil.example', 'http://skaterpain.com', 'https://skaterpain.com.evil.example', null]) {
      const res = await send('GET', `/submissions?contributor=${ALICE}`, { origin })
      expect(res.status, String(origin)).toBe(403)
      expect(res.headers.get('access-control-allow-origin')).toBeNull()
    }
  })

  it('allows localhost only when development mode is on', async () => {
    const off = setup()
    expect((await off.send('GET', `/submissions?contributor=${ALICE}`, { origin: 'http://localhost:5173' })).status).toBe(403)
    const on = setup({ allowLocalhost: true })
    expect((await on.send('GET', `/submissions?contributor=${ALICE}`, { origin: 'http://localhost:5173' })).status).toBe(200)
    expect((await on.send('GET', `/submissions?contributor=${ALICE}`, { origin: 'http://localhost.evil.example' })).status).toBe(403)
  })

  it('lets a contributor touch only their own entries', async () => {
    const { db, send } = setup()
    const res = await send('POST', '/submissions', { body: { contributor: ALICE, submission: submission() } })
    const { id } = (await res.json()) as { id: string }

    expect(await (await send('GET', `/submissions?contributor=${BOB}`)).json()).toEqual({ entries: [] })
    expect((await send('DELETE', `/submissions/${id}?contributor=${BOB}`)).status).toBe(404)
    expect((await send('PUT', `/submissions/${id}/outcomes`, { body: { contributor: BOB, outcomes: [] } })).status).toBe(404)
    expect((await send('DELETE', `/submissions/${id}`)).status).toBe(404)
    expect(db.rows).toHaveLength(1)
  })
})

describe('what it accepts', () => {
  it('rejects unknown or altered fields', async () => {
    const { db, send } = setup()
    const extra = { ...submission(), email: 'me@example.com' }
    expect((await send('POST', '/submissions', { body: { contributor: ALICE, submission: extra } })).status).toBe(422)
    const unrounded = submission()
    unrounded.feet.R.lengthMm = 263
    expect((await send('POST', '/submissions', { body: { contributor: ALICE, submission: unrounded } })).status).toBe(422)
    expect((await send('POST', '/submissions', { body: { contributor: ALICE, submission: submission(), admin: true } })).status).toBe(400)
    expect((await send('POST', '/submissions', { body: { contributor: 'me', submission: submission() } })).status).toBe(400)
    expect((await send('POST', '/submissions', { body: { contributor: ALICE, submission: { junk: true } } })).status).toBe(422)
    expect(db.rows).toEqual([])
  })

  it('accepts pins, but not finer or with more in them than the app shares', async () => {
    const { db, send } = setup()
    const withPin = (pin: Record<string, unknown>) => {
      const s = submission()
      s.feet.R.marks.push({ zone: 'heel-back', sensation: 'sharp', severity: 3, moments: [], onset: 'late', pin: { u: 0.01, v: -0.05, h: 42, view: 'rear', ...pin } as never })
      return s
    }
    expect((await send('POST', '/submissions', { body: { contributor: ALICE, submission: withPin({ h: 41.6 }) } })).status).toBe(422)
    expect((await send('POST', '/submissions', { body: { contributor: ALICE, submission: withPin({ note: 'left heel' }) } })).status).toBe(422)
    expect((await send('POST', '/submissions', { body: { contributor: ALICE, submission: withPin({ view: 'front' }) } })).status).toBe(422)
    expect(db.rows).toEqual([])
    expect((await send('POST', '/submissions', { body: { contributor: ALICE, submission: withPin({}) } })).status).toBe(201)
    expect(JSON.parse(db.rows[0].body).feet.R.marks.at(-1).pin).toEqual({ u: 0.01, v: -0.05, h: 42, view: 'rear' })
  })

  it('accepts the smoke test’s submission (with a pin) as it stands', () => {
    const smoke = JSON.parse(smokeSubmission) as unknown
    const checked = validateSubmission(smoke)
    expect(checked.ok && canonical(checked.value)).toBe(canonical(smoke))
  })

  it('validates outcomes like a full submission', async () => {
    const { send } = setup()
    const { id } = (await (await send('POST', '/submissions', { body: { contributor: ALICE, submission: submission() } })).json()) as { id: string }
    const bad = [{ actionId: 'x', side: 'Q', month: '2026-11', result: 'better' }]
    expect((await send('PUT', `/submissions/${id}/outcomes`, { body: { contributor: ALICE, outcomes: bad } })).status).toBe(422)
    expect((await send('PUT', `/submissions/${id}/outcomes`, { body: { contributor: ALICE, outcomes: 'none' } })).status).toBe(400)
  })

  it('wants JSON, and not too much of it', async () => {
    const { send } = setup()
    const asText = await send('POST', '/submissions', { body: 'contributor=x', headers: { 'content-type': 'text/plain' } })
    expect(asText.status).toBe(415)
    expect((await send('POST', '/submissions', { body: '{"contributor":' })).status).toBe(400)
    const huge = JSON.stringify({ contributor: ALICE, submission: { pad: 'x'.repeat(MAX_BODY_BYTES) } })
    expect((await send('POST', '/submissions', { body: huge })).status).toBe(413)
    // A client that lies about the length is still cut off while reading.
    const liar = await send('POST', '/submissions', { body: huge, headers: { 'content-length': '10' } }).catch(() => null)
    if (liar) expect(liar.status).toBe(413)
  })

  it('caps how many entries one contributor can keep', async () => {
    const { send } = setup()
    for (let i = 0; i < MAX_ENTRIES_PER_CONTRIBUTOR; i++) {
      expect((await send('POST', '/submissions', { body: { contributor: ALICE, submission: submission() } })).status).toBe(201)
    }
    expect((await send('POST', '/submissions', { body: { contributor: ALICE, submission: submission() } })).status).toBe(409)
  })

  it('refuses odd paths, ids and methods', async () => {
    const { send } = setup()
    expect((await send('GET', '/admin')).status).toBe(404)
    expect((await send('DELETE', `/submissions/../etc?contributor=${ALICE}`)).status).toBe(404)
    expect((await send('DELETE', `/submissions/s_nothex?contributor=${ALICE}`)).status).toBe(404)
    expect((await send('PATCH', '/submissions')).status).toBe(405)
    expect((await send('GET', '/submissions?contributor=../x')).status).toBe(400)
  })
})

describe('limits, totals and errors', () => {
  it('rate-limits with a daily salted hash, never the raw address', async () => {
    let allow = true
    const keys: string[] = []
    let day = '2026-11-30'
    const { send } = setup({
      limit: async (_k, key) => {
        keys.push(key)
        return allow
      },
      now: () => new Date(`${day}T10:00:00Z`),
    })
    await send('GET', `/submissions?contributor=${ALICE}`)
    day = '2026-12-01'
    await send('GET', `/submissions?contributor=${ALICE}`)
    expect(keys[0]).toMatch(/^[0-9a-f]{64}$/)
    expect(keys[0]).not.toBe(keys[1])
    allow = false
    const res = await send('POST', '/submissions', { body: { contributor: ALICE, submission: submission() } })
    expect(res.status).toBe(429)
    expect(res.headers.get('access-control-allow-origin')).toBe(SITE)
  })

  it('reports a total count and nothing else', async () => {
    const { send } = setup()
    await send('POST', '/submissions', { body: { contributor: ALICE, submission: submission() } })
    await send('POST', '/submissions', { body: { contributor: BOB, submission: submission() } })
    expect(await (await send('GET', '/stats')).json()).toEqual({ submissions: 2 })
  })

  it('sends safe headers and generic errors', async () => {
    const { db, send } = setup()
    db.fail = true
    const res = await send('GET', `/submissions?contributor=${ALICE}`)
    expect(res.status).toBe(500)
    expect(await res.text()).toBe('{"error":"internal"}')
    expect(res.headers.get('content-type')).toMatch(/^application\/json/)
    expect(res.headers.get('x-content-type-options')).toBe('nosniff')
    expect(res.headers.get('cache-control')).toBe('no-store')
  })
})
