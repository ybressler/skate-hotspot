import { MAX_ENTRIES_PER_CONTRIBUTOR, type Outcome, type StoredSubmission, type Submission } from '../schema'
import type { ContributionStore } from '../store'
import { SUBMISSION_ID, StoreError, newSubmissionId } from '../storeUtil'
import { validateSubmission } from '../validate'

const KEY = 'skate-hotspot/contributions/v1'

export interface StorageLike {
  getItem(key: string): string | null
  setItem(key: string, value: string): void
  removeItem(key: string): void
}

/**
 * Fallback when no collection server is connected: contributions stay in this
 * browser. The device's own list doubles as "all" so the dashboard can be
 * developed and checked locally.
 */
export function createLocalStore(storage: StorageLike | null = safeLocalStorage()): ContributionStore {
  const read = (): StoredSubmission[] => {
    try {
      const raw = storage?.getItem(KEY)
      if (!raw) return []
      const parsed = JSON.parse(raw) as unknown
      if (!Array.isArray(parsed)) return []
      return parsed.slice(0, MAX_ENTRIES_PER_CONTRIBUTOR).flatMap((e) => {
        const checked = validateSubmission((e as StoredSubmission)?.submission)
        const id = (e as StoredSubmission)?.id
        return checked.ok && typeof id === 'string' && SUBMISSION_ID.test(id) ? [{ id, submission: checked.value }] : []
      })
    } catch {
      return []
    }
  }
  const write = (entries: StoredSubmission[]) => {
    if (!storage) throw new StoreError('unavailable', 'This browser is blocking local storage, so nothing can be saved here.')
    try {
      if (entries.length) storage.setItem(KEY, JSON.stringify(entries))
      else storage.removeItem(KEY)
    } catch {
      throw new StoreError('unavailable', 'This browser’s storage is full or blocked, so the contribution wasn’t saved.')
    }
  }

  return {
    kind: 'local',
    label: 'Saved on this device only. No collection server is connected.',
    canReadAll: true,
    async submit(s: Submission) {
      const checked = validateSubmission(s)
      if (!checked.ok) throw new StoreError('invalid', `This contribution is incomplete: ${checked.errors[0]}`)
      const entries = read()
      if (entries.length >= MAX_ENTRIES_PER_CONTRIBUTOR) {
        throw new StoreError('limit', 'This device already holds the most contributions it keeps. Delete an older one first.')
      }
      const id = newSubmissionId()
      write([...entries, { id, submission: checked.value }])
      return { id }
    },
    async mine() {
      return read()
    },
    async remove(id: string) {
      write(read().filter((e) => e.id !== id))
    },
    async setOutcomes(id: string, outcomes: Outcome[]) {
      const entries = read()
      const target = entries.find((e) => e.id === id)
      if (!target) throw new StoreError('not_found', 'That contribution no longer exists.')
      const checked = validateSubmission({ ...target.submission, outcomes })
      if (!checked.ok) throw new StoreError('invalid', `Those outcomes can’t be saved: ${checked.errors[0]}`)
      write(entries.map((e) => (e.id === id ? { ...e, submission: checked.value } : e)))
    },
    async all() {
      return read()
    },
  }
}

function safeLocalStorage(): StorageLike | null {
  try {
    return typeof localStorage === 'undefined' ? null : localStorage
  } catch {
    return null
  }
}
