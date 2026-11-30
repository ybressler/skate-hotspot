import type { Outcome, StoredSubmission, Submission } from '../schema'
import type { ContributionStore } from '../store'
import { StoreError } from '../storeUtil'
import { validateSubmission } from '../validate'

const CONTRIBUTOR_KEY = 'skate-hotspot/contributor/v1'

/**
 * Sends contributions to a self-hosted endpoint, set at build time with
 * VITE_COLLECT_URL. The HTTP contract is in DATA.md. The contributor id is a
 * random token kept in this browser so a person can list and delete their own
 * entries; it is not derived from anything about them.
 */
export function connectHttp(base = (import.meta.env.VITE_COLLECT_URL as string | undefined)?.replace(/\/+$/, '')): ContributionStore | null {
  if (!base || (!/^https:\/\//.test(base) && !/^http:\/\/localhost(:\d+)?$/.test(base))) return null
  const contributor = contributorId()

  const request = async <T>(path: string, init?: RequestInit): Promise<T> => {
    let res: Response
    try {
      res = await fetch(`${base}${path}`, {
        ...init,
        headers: { 'content-type': 'application/json', ...init?.headers },
      })
    } catch {
      throw new StoreError('unavailable', 'The collection server didn’t respond. Check your connection and try again.')
    }
    if (res.status === 429) throw new StoreError('resource_exhausted', 'Too many requests right now. Wait a minute and try again.')
    if (!res.ok) throw new StoreError('http_' + res.status, `The collection server refused the request (status ${res.status}).`)
    return res.status === 204 ? (undefined as T) : ((await res.json()) as T)
  }

  return {
    kind: 'http',
    label: 'Sent to the collection server',
    canReadAll: false,
    async submit(s: Submission) {
      const checked = validateSubmission(s)
      if (!checked.ok) throw new StoreError('invalid', `This contribution is incomplete: ${checked.errors[0]}`)
      const out = await request<{ id?: unknown }>('/submissions', {
        method: 'POST',
        body: JSON.stringify({ contributor, submission: checked.value }),
      })
      if (typeof out?.id !== 'string') throw new StoreError('bad_response', 'The collection server sent an unexpected reply.')
      return { id: out.id }
    },
    async mine() {
      const out = await request<{ entries?: unknown }>(`/submissions?contributor=${encodeURIComponent(contributor)}`)
      if (!Array.isArray(out?.entries)) return []
      return out.entries.flatMap((e: unknown) => {
        const { id, submission } = (e ?? {}) as { id?: unknown; submission?: unknown }
        const checked = validateSubmission(submission)
        return typeof id === 'string' && checked.ok ? [{ id, submission: checked.value } satisfies StoredSubmission] : []
      })
    },
    async remove(id: string) {
      await request(`/submissions/${encodeURIComponent(id)}?contributor=${encodeURIComponent(contributor)}`, { method: 'DELETE' })
    },
    async setOutcomes(id: string, outcomes: Outcome[]) {
      await request(`/submissions/${encodeURIComponent(id)}/outcomes`, {
        method: 'PUT',
        body: JSON.stringify({ contributor, outcomes }),
      })
    },
  }
}

function contributorId(): string {
  try {
    const existing = localStorage.getItem(CONTRIBUTOR_KEY)
    if (existing) return existing
    const bytes = new Uint8Array(12)
    crypto.getRandomValues(bytes)
    const id = 'c_' + [...bytes].map((b) => b.toString(16).padStart(2, '0')).join('')
    localStorage.setItem(CONTRIBUTOR_KEY, id)
    return id
  } catch {
    // Storage blocked: a per-visit id still lets the person manage what they add now.
    return 'c_' + Math.random().toString(16).slice(2, 18)
  }
}
