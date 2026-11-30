import { MAX_ENTRIES_PER_CONTRIBUTOR, type Outcome, type StoredSubmission, type Submission } from '../schema'
import type { ContributionStore } from '../store'
import { StoreError } from '../storeUtil'
import { validateSubmission } from '../validate'

const CONTRIBUTOR_KEY = 'skate-hotspot/contributor/v1'
const CONTRIBUTOR_ID = /^c_[0-9a-f]{24}$/
/** Ids the server hands back go into URLs and the UI, so keep them short and plain. */
const ENTRY_ID = /^[A-Za-z0-9_-]{1,64}$/
const TIMEOUT_MS = 15_000
/** A reply larger than this isn't one of ours (40 entries are well under 1 MB). */
const MAX_REPLY_BYTES = 1_000_000

/**
 * Only an https:// origin (or http://localhost for development), with no
 * credentials, query or fragment. Returns the normalised base, or null.
 */
export function collectBase(raw: string | undefined): string | null {
  if (!raw) return null
  let u: URL
  try {
    u = new URL(raw)
  } catch {
    return null
  }
  const local = u.protocol === 'http:' && u.hostname === 'localhost'
  if ((u.protocol !== 'https:' && !local) || u.username || u.password || u.search || u.hash) return null
  return `${u.origin}${u.pathname.replace(/\/+$/, '')}`
}

/**
 * Sends contributions to a self-hosted endpoint, set at build time with
 * VITE_COLLECT_URL. The HTTP contract is in DATA.md. The contributor id is a
 * random token kept in this browser so a person can list and delete their own
 * entries; it is not derived from anything about them.
 *
 * Requests never carry cookies or a referrer, time out, and every reply is
 * validated before the app uses it.
 */
export function connectHttp(
  raw = import.meta.env.VITE_COLLECT_URL as string | undefined,
  fetchImpl: typeof fetch = (...a) => fetch(...a),
): ContributionStore | null {
  const base = collectBase(raw)
  if (!base) return null
  const contributor = contributorId()

  const request = async (path: string, init?: RequestInit): Promise<unknown> => {
    let res: Response
    try {
      res = await fetchImpl(`${base}${path}`, {
        ...init,
        headers: { 'content-type': 'application/json', ...init?.headers },
        credentials: 'omit',
        referrerPolicy: 'no-referrer',
        cache: 'no-store',
        redirect: 'error',
        signal: AbortSignal.timeout(TIMEOUT_MS),
      })
    } catch {
      throw new StoreError('unavailable', 'The collection server didn’t respond. Check your connection and try again.')
    }
    if (res.status === 429) throw new StoreError('resource_exhausted', 'Too many requests right now. Wait a minute and try again.')
    if (!res.ok) throw new StoreError('http_' + res.status, `The collection server refused the request (status ${res.status}).`)
    if (res.status === 204) return undefined
    const bad = () => new StoreError('bad_response', 'The collection server sent an unexpected reply.')
    if (!/^application\/json\b/i.test(res.headers.get('content-type') ?? '')) throw bad()
    try {
      const text = await res.text()
      if (text.length > MAX_REPLY_BYTES) throw bad()
      return JSON.parse(text) as unknown
    } catch {
      throw bad()
    }
  }

  const checkId = (id: string) => {
    if (!ENTRY_ID.test(id)) throw new StoreError('not_found', 'That contribution no longer exists.')
    return encodeURIComponent(id)
  }

  const mine = async (): Promise<StoredSubmission[]> => {
    const out = (await request(`/submissions?contributor=${encodeURIComponent(contributor)}`)) as { entries?: unknown } | undefined
    if (!Array.isArray(out?.entries)) return []
    const seen = new Set<string>()
    return out.entries.slice(0, MAX_ENTRIES_PER_CONTRIBUTOR * 2).flatMap((e: unknown) => {
      const { id, submission } = (e ?? {}) as { id?: unknown; submission?: unknown }
      if (typeof id !== 'string' || !ENTRY_ID.test(id) || seen.has(id)) return []
      const checked = validateSubmission(submission)
      if (!checked.ok) return []
      seen.add(id)
      return [{ id, submission: checked.value } satisfies StoredSubmission]
    })
  }

  return {
    kind: 'http',
    label: 'Sent to the collection server',
    canReadAll: false,
    async submit(s: Submission) {
      const checked = validateSubmission(s)
      if (!checked.ok) throw new StoreError('invalid', `This contribution is incomplete: ${checked.errors[0]}`)
      const out = (await request('/submissions', {
        method: 'POST',
        body: JSON.stringify({ contributor, submission: checked.value }),
      })) as { id?: unknown } | undefined
      if (typeof out?.id !== 'string' || !ENTRY_ID.test(out.id)) {
        throw new StoreError('bad_response', 'The collection server sent an unexpected reply.')
      }
      return { id: out.id }
    },
    mine,
    async remove(id: string) {
      await request(`/submissions/${checkId(id)}?contributor=${encodeURIComponent(contributor)}`, { method: 'DELETE' })
    },
    async setOutcomes(id: string, outcomes: Outcome[]) {
      const path = `/submissions/${checkId(id)}/outcomes`
      // Validate the outcomes the same way a full submission is validated.
      const own = (await mine()).find((e) => e.id === id)
      if (!own) throw new StoreError('not_found', 'That contribution no longer exists.')
      const checked = validateSubmission({ ...own.submission, outcomes })
      if (!checked.ok) throw new StoreError('invalid', `Those outcomes can’t be saved: ${checked.errors[0]}`)
      await request(path, {
        method: 'PUT',
        body: JSON.stringify({ contributor, outcomes: checked.value.outcomes }),
      })
    },
  }
}

function contributorId(): string {
  try {
    const existing = localStorage.getItem(CONTRIBUTOR_KEY)
    if (existing && CONTRIBUTOR_ID.test(existing)) return existing
    const id = randomContributorId()
    localStorage.setItem(CONTRIBUTOR_KEY, id)
    return id
  } catch {
    // Storage blocked: a per-visit id still lets the person manage what they add now.
    return randomContributorId()
  }
}

function randomContributorId(): string {
  const bytes = new Uint8Array(12)
  crypto.getRandomValues(bytes)
  return 'c_' + [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
}
