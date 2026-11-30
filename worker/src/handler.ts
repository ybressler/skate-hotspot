import { MAX_ENTRIES_PER_CONTRIBUTOR } from '../../src/data/schema'
import { validateSubmission } from '../../src/data/validate'

/**
 * The collection server's request handling, written against standard Web APIs
 * so it runs unchanged in the Worker and in unit tests. The HTTP contract is the
 * one `src/data/stores/http.ts` speaks (see DATA.md).
 *
 * The contributor token is a random id the browser keeps; it acts as the key to
 * that person's own entries. Only its SHA-256 is stored. Nothing about the
 * visitor's address is stored: rate limits use a salted hash that rotates daily.
 */

/** One stored submission, as the database adapter returns it. */
export interface StoredRow {
  id: string
  contributorHash: string
  body: string
}

export interface NewRow extends StoredRow {
  createdMonth: string
  schemaVersion: number
  knowledgeVersion: string
}

/** What the handler needs from storage. `src/d1.ts` implements it on D1. */
export interface SubmissionsDb {
  count(): Promise<number>
  listFor(contributorHash: string, limit: number): Promise<{ id: string; body: string }[]>
  get(id: string): Promise<StoredRow | null>
  /** Inserts unless the contributor already has `max` entries. Returns whether it inserted. */
  insertIfUnder(row: NewRow, max: number): Promise<boolean>
  updateBody(id: string, body: string): Promise<void>
  remove(id: string): Promise<void>
}

export interface Deps {
  db: SubmissionsDb
  /** Returns false when `key` is over the limit for this kind of request. */
  limit(kind: 'read' | 'write', key: string): Promise<boolean>
  allowedOrigin: string
  /** Development only: also allow http://localhost and http://127.0.0.1 on any port. */
  allowLocalhost: boolean
  now?: () => Date
}

/** A submission is well under 10 KB; anything bigger isn't one of ours. */
export const MAX_BODY_BYTES = 32 * 1024
const CONTRIBUTOR = /^c_[0-9a-f]{24}$/
const SUBMISSION_ID = /^s_[0-9a-f]{16}$/
const METHODS = 'GET, POST, PUT, DELETE'

const BASE_HEADERS: Record<string, string> = {
  'x-content-type-options': 'nosniff',
  'cache-control': 'no-store',
  'referrer-policy': 'no-referrer',
  'content-security-policy': "default-src 'none'; frame-ancestors 'none'",
}

export async function handle(request: Request, deps: Deps): Promise<Response> {
  const origin = request.headers.get('origin')
  const cors = allowedOrigin(origin, deps) ? origin : null
  try {
    if (request.method === 'OPTIONS') return preflight(request, cors)
    // Browsers always send Origin on these cross-origin requests; anything else isn't the site.
    if (!cors) return error(403, 'forbidden', null)

    const url = new URL(request.url)
    const parts = url.pathname.split('/').filter(Boolean)
    const key = await clientKey(request, deps.now?.() ?? new Date())

    if (parts.length === 1 && parts[0] === 'stats') {
      if (request.method !== 'GET') return error(405, 'method_not_allowed', cors)
      if (!(await deps.limit('read', key))) return error(429, 'rate_limited', cors)
      return json(200, { submissions: await deps.db.count() }, cors)
    }
    if (parts[0] !== 'submissions' || parts.length > 3) return error(404, 'not_found', cors)

    if (parts.length === 1) {
      if (request.method === 'POST') {
        if (!(await deps.limit('write', key))) return error(429, 'rate_limited', cors)
        return await submit(request, deps, cors)
      }
      if (request.method === 'GET') {
        if (!(await deps.limit('read', key))) return error(429, 'rate_limited', cors)
        const contributor = url.searchParams.get('contributor') ?? ''
        if (!CONTRIBUTOR.test(contributor)) return error(400, 'bad_request', cors)
        const rows = await deps.db.listFor(await sha256(contributor), MAX_ENTRIES_PER_CONTRIBUTOR)
        return json(200, { entries: rows.map((r) => ({ id: r.id, submission: JSON.parse(r.body) as unknown })) }, cors)
      }
      return error(405, 'method_not_allowed', cors)
    }

    const id = parts[1]
    if (!SUBMISSION_ID.test(id)) return error(404, 'not_found', cors)

    if (parts.length === 2) {
      if (request.method !== 'DELETE') return error(405, 'method_not_allowed', cors)
      if (!(await deps.limit('write', key))) return error(429, 'rate_limited', cors)
      const row = await owned(deps.db, id, url.searchParams.get('contributor'))
      if (!row) return error(404, 'not_found', cors)
      await deps.db.remove(id)
      return empty(cors)
    }

    if (parts[2] !== 'outcomes') return error(404, 'not_found', cors)
    if (request.method !== 'PUT') return error(405, 'method_not_allowed', cors)
    if (!(await deps.limit('write', key))) return error(429, 'rate_limited', cors)
    return await setOutcomes(request, deps, id, cors)
  } catch (e) {
    console.error(JSON.stringify({ message: 'request failed', error: e instanceof Error ? e.message : String(e) }))
    return error(500, 'internal', cors)
  }
}

async function submit(request: Request, deps: Deps, cors: string): Promise<Response> {
  const body = await readJson(request)
  if (body instanceof Response) return withCors(body, cors)
  if (!exactKeys(body, ['contributor', 'submission'])) return error(400, 'bad_request', cors)
  const { contributor, submission } = body as { contributor: unknown; submission: unknown }
  if (typeof contributor !== 'string' || !CONTRIBUTOR.test(contributor)) return error(400, 'bad_request', cors)

  // The validator rebuilds the submission field by field. The client sends what
  // the same validator produced, so any difference means unknown or altered fields.
  const checked = validateSubmission(submission)
  if (!checked.ok || canonical(checked.value) !== canonical(submission)) return error(422, 'invalid', cors)

  const id = newId()
  const inserted = await deps.db.insertIfUnder(
    {
      id,
      contributorHash: await sha256(contributor),
      createdMonth: checked.value.createdMonth,
      schemaVersion: checked.value.schemaVersion,
      knowledgeVersion: checked.value.knowledgeVersion,
      body: JSON.stringify(checked.value),
    },
    MAX_ENTRIES_PER_CONTRIBUTOR,
  )
  if (!inserted) return error(409, 'too_many_entries', cors)
  return json(201, { id }, cors)
}

async function setOutcomes(request: Request, deps: Deps, id: string, cors: string): Promise<Response> {
  const body = await readJson(request)
  if (body instanceof Response) return withCors(body, cors)
  if (!exactKeys(body, ['contributor', 'outcomes'])) return error(400, 'bad_request', cors)
  const { contributor, outcomes } = body as { contributor: unknown; outcomes: unknown }
  if (!Array.isArray(outcomes)) return error(400, 'bad_request', cors)

  const row = await owned(deps.db, id, contributor)
  if (!row) return error(404, 'not_found', cors)
  const checked = validateSubmission({ ...(JSON.parse(row.body) as object), outcomes })
  if (!checked.ok || canonical(checked.value.outcomes) !== canonical(outcomes)) return error(422, 'invalid', cors)
  await deps.db.updateBody(id, JSON.stringify(checked.value))
  return empty(cors)
}

/** The row, if it exists and belongs to this contributor token. Compares hashes in constant time. */
async function owned(db: SubmissionsDb, id: string, contributor: unknown): Promise<StoredRow | null> {
  if (typeof contributor !== 'string' || !CONTRIBUTOR.test(contributor)) return null
  const [row, hash] = await Promise.all([db.get(id), sha256(contributor)])
  return row && sameHash(row.contributorHash, hash) ? row : null
}

function allowedOrigin(origin: string | null, deps: Deps): origin is string {
  if (!origin) return false
  if (origin === deps.allowedOrigin) return true
  if (!deps.allowLocalhost) return false
  try {
    const u = new URL(origin)
    return u.protocol === 'http:' && (u.hostname === 'localhost' || u.hostname === '127.0.0.1') && u.origin === origin
  } catch {
    return false
  }
}

function preflight(request: Request, cors: string | null): Response {
  const method = request.headers.get('access-control-request-method') ?? ''
  if (!cors || !METHODS.split(', ').includes(method)) return new Response(null, { status: 403, headers: BASE_HEADERS })
  return new Response(null, {
    status: 204,
    headers: {
      ...BASE_HEADERS,
      ...corsHeaders(cors),
      'access-control-allow-methods': METHODS,
      'access-control-allow-headers': 'content-type',
      'access-control-max-age': '600',
    },
  })
}

/** Reads a JSON body of at most MAX_BODY_BYTES, refusing anything that isn't declared as JSON. */
async function readJson(request: Request): Promise<unknown> {
  if (!/^application\/json\b/i.test(request.headers.get('content-type') ?? '')) return error(415, 'unsupported_media_type', null)
  const declared = Number(request.headers.get('content-length') ?? '0')
  if (declared > MAX_BODY_BYTES) return error(413, 'too_large', null)
  if (!request.body) return error(400, 'bad_request', null)

  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  for (;;) {
    const { done, value } = await reader.read()
    if (done) break
    total += value.byteLength
    if (total > MAX_BODY_BYTES) {
      await reader.cancel()
      return error(413, 'too_large', null)
    }
    chunks.push(value)
  }
  const bytes = new Uint8Array(total)
  let at = 0
  for (const c of chunks) {
    bytes.set(c, at)
    at += c.byteLength
  }
  try {
    return JSON.parse(new TextDecoder().decode(bytes)) as unknown
  } catch {
    return error(400, 'bad_request', null)
  }
}

function exactKeys(x: unknown, keys: string[]): boolean {
  if (!x || typeof x !== 'object' || Array.isArray(x)) return false
  const own = Object.keys(x)
  return own.length === keys.length && keys.every((k) => own.includes(k))
}

/** JSON with object keys sorted and undefined values dropped, for comparing structures. */
export function canonical(x: unknown): string {
  return JSON.stringify(x, (_k, v: unknown) =>
    v && typeof v === 'object' && !Array.isArray(v)
      ? Object.fromEntries(Object.entries(v as Record<string, unknown>).sort(([a], [b]) => (a < b ? -1 : a > b ? 1 : 0)))
      : v,
  )
}

/** Rate-limit key: the address hashed with the day, so it can't be reversed or tracked across days. */
async function clientKey(request: Request, now: Date): Promise<string> {
  const ip = request.headers.get('cf-connecting-ip') ?? 'unknown'
  return sha256(`skaterpain-collect|${now.toISOString().slice(0, 10)}|${ip}`)
}

export async function sha256(text: string): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text))
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('')
}

/** Constant-time comparison of two hex SHA-256 digests. */
function sameHash(a: string, b: string): boolean {
  if (a.length !== 64 || b.length !== 64) return false
  let diff = 0
  for (let i = 0; i < 64; i++) diff |= a.charCodeAt(i) ^ b.charCodeAt(i)
  return diff === 0
}

function newId(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(8))
  return 's_' + [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}

function corsHeaders(origin: string): Record<string, string> {
  return { 'access-control-allow-origin': origin, vary: 'Origin' }
}

function json(status: number, body: unknown, cors: string | null): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...BASE_HEADERS, 'content-type': 'application/json; charset=utf-8', ...(cors ? corsHeaders(cors) : { vary: 'Origin' }) },
  })
}

function empty(cors: string): Response {
  return new Response(null, { status: 204, headers: { ...BASE_HEADERS, ...corsHeaders(cors) } })
}

/** Error bodies say what kind of error it was and nothing more. */
function error(status: number, code: string, cors: string | null): Response {
  return json(status, { error: code }, cors)
}

function withCors(res: Response, cors: string): Response {
  const headers = new Headers(res.headers)
  for (const [k, v] of Object.entries(corsHeaders(cors))) headers.set(k, v)
  return new Response(res.body, { status: res.status, headers })
}
