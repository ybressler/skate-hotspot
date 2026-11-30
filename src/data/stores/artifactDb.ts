import type { RuntimeDb, RuntimeDbError, RuntimeUser } from '../claude-runtime'
import { MAX_ENTRIES_PER_CONTRIBUTOR, type Outcome, type StoredSubmission, type Submission } from '../schema'
import type { ContributionStore } from '../store'
import { SUBMISSION_ID, StoreError, newSubmissionId } from '../storeUtil'
import { validateSubmission } from '../validate'

/**
 * Stores contributions in the claude.ai page's shared database.
 *
 * Layout: one document per contributor at `submissions/<viewer id>`, holding
 * `{ entries: StoredSubmission[], updatedMonth }`. The page declares
 *   { path: "submissions", read: "admin", write: "owner" },
 *   { path: "submissions/{self}", read: "interact", write: "interact" }
 * so each contributor reads and writes only their own document, while the
 * owner and editors read everyone's and only the owner can remove junk.
 */

const COLLECTION = 'submissions'
/** Stay clear of the store's 256 KiB document limit. */
const MAX_DOC_BYTES = 240_000
const CONNECT_TIMEOUT_MS = 10_000

export async function connectArtifactDb(): Promise<ContributionStore | null> {
  const runtime = typeof window === 'undefined' ? undefined : window.claude
  if (!runtime?.use) return null
  const caps = await withTimeout(Promise.all([runtime.use('db'), runtime.use('user')]), CONNECT_TIMEOUT_MS)
  if (!caps) return null
  const [db, user] = caps
  if (!db || !user) return null
  const uid = await user.id()
  // The id becomes a document path segment, so it must be exactly one plain segment.
  if (!uid || !/^[A-Za-z0-9_\-.~:@+]{1,200}$/.test(uid) || uid === '.' || uid === '..') return null
  const [isOwner, canEdit, canWrite] = await Promise.all([user.isOwner(), user.canEdit(), user.can('data.write')])
  return createArtifactStore({ db, user, uid, canReadAll: isOwner || canEdit, canWrite })
}

export function createArtifactStore(opts: {
  db: RuntimeDb
  user?: RuntimeUser
  uid: string
  canReadAll: boolean
  /** `can("data.write")`: null means the platform said nothing, so let a refused write decide. */
  canWrite: boolean | null
}): ContributionStore {
  const { db, uid } = opts
  const ref = () => db.doc(`${COLLECTION}/${uid}`)
  let readOnlyReason =
    opts.canWrite === false
      ? 'You can view this page but not add to it. Ask its owner for Contributor access to share your data.'
      : undefined

  const readMine = async (): Promise<StoredSubmission[]> => {
    const snap = await call(() => ref().get())
    return snap.exists ? cleanEntries(snap.data()?.entries) : []
  }

  const writeMine = async (entries: StoredSubmission[], month: string) => {
    if (!entries.length) return call(() => ref().delete())
    const body = { entries, updatedMonth: month }
    if (new TextEncoder().encode(JSON.stringify(body)).length > MAX_DOC_BYTES) {
      throw new StoreError('too_large', 'Your contributions have reached the storage limit. Delete an older one to add a new one.')
    }
    try {
      await call(() => ref().set(body))
    } catch (e) {
      if (e instanceof StoreError && e.code === 'invalid_argument') {
        readOnlyReason = VIEW_ONLY
        throw new StoreError('view_only', VIEW_ONLY)
      }
      throw e
    }
  }

  const store: ContributionStore = {
    kind: 'artifact-db',
    label: 'Saved to this page’s shared database',
    canReadAll: opts.canReadAll,
    get readOnlyReason() {
      return readOnlyReason
    },
    async submit(s: Submission) {
      if (readOnlyReason) throw new StoreError('view_only', readOnlyReason)
      const checked = validateSubmission(s)
      if (!checked.ok) throw new StoreError('invalid', `This contribution is incomplete: ${checked.errors[0]}`)
      const entries = await readMine()
      if (entries.length >= MAX_ENTRIES_PER_CONTRIBUTOR) {
        throw new StoreError('limit', `You’ve shared ${entries.length} contributions, the most one person can keep. Delete an older one first.`)
      }
      const id = newSubmissionId()
      await writeMine([...entries, { id, submission: checked.value }], checked.value.createdMonth)
      return { id }
    },
    mine: readMine,
    async remove(id: string) {
      const entries = await readMine()
      await writeMine(
        entries.filter((e) => e.id !== id),
        entries[0]?.submission.createdMonth ?? '',
      )
    },
    async setOutcomes(id: string, outcomes: Outcome[]) {
      const entries = await readMine()
      const next = entries.map((e) => (e.id === id ? { ...e, submission: { ...e.submission, outcomes } } : e))
      const target = next.find((e) => e.id === id)
      if (!target) throw new StoreError('not_found', 'That contribution no longer exists.')
      const checked = validateSubmission(target.submission)
      if (!checked.ok) throw new StoreError('invalid', `Those outcomes can’t be saved: ${checked.errors[0]}`)
      await writeMine(next, checked.value.createdMonth)
    },
  }

  if (opts.canReadAll) {
    store.all = async () => {
      const snap = await call(() => db.collection(COLLECTION).get())
      return snap.docs.flatMap((d) => (d.exists ? cleanEntries(d.data()?.entries) : []))
    }
  }
  return store
}

const VIEW_ONLY = 'This page is view-only for you, so it can’t save contributions. Ask its owner for Contributor access.'

/** Shared data is untrusted: keep only entries that pass validation. */
function cleanEntries(raw: unknown): StoredSubmission[] {
  if (!Array.isArray(raw)) return []
  return raw.slice(0, MAX_ENTRIES_PER_CONTRIBUTOR).flatMap((e) => {
    if (!e || typeof e !== 'object') return []
    const { id, submission } = e as { id?: unknown; submission?: unknown }
    if (typeof id !== 'string' || !SUBMISSION_ID.test(id)) return []
    const checked = validateSubmission(submission)
    return checked.ok ? [{ id, submission: checked.value }] : []
  })
}

/** Runs a store call, retrying a transient failure once, and maps errors to plain words. */
async function call<T>(fn: () => Promise<T>): Promise<T> {
  try {
    return await fn()
  } catch (e) {
    if (codeOf(e) === 'unavailable') {
      await new Promise((r) => setTimeout(r, 300 + Math.random() * 500))
      try {
        return await fn()
      } catch (e2) {
        throw toStoreError(e2)
      }
    }
    throw toStoreError(e)
  }
}

function codeOf(e: unknown): string {
  return e && typeof e === 'object' && 'code' in e ? String((e as RuntimeDbError).code) : 'unavailable'
}

export function toStoreError(e: unknown): StoreError {
  if (e instanceof StoreError) return e
  const code = codeOf(e)
  switch (code) {
    case 'invalid_argument':
      return new StoreError(code, VIEW_ONLY)
    case 'quota_exceeded':
      return new StoreError(code, 'The collection is full. The page owner needs to export and clear older entries before more can be added.')
    case 'resource_exhausted':
      return new StoreError(code, 'Too many requests right now. Wait a minute and try again.')
    case 'revoked':
      return new StoreError(code, 'Your access to this page changed. Reload the page to continue.')
    case 'not_granted':
    case 'capability_disabled':
    case 'capability_removed':
      return new StoreError(code, 'Saving isn’t available in this view of the page.')
    default:
      return new StoreError('unavailable', 'The database didn’t respond. Check your connection and try again in a moment.')
  }
}

async function withTimeout<T>(p: Promise<T>, ms: number): Promise<T | null> {
  let timer: ReturnType<typeof setTimeout> | undefined
  const timeout = new Promise<null>((r) => {
    timer = setTimeout(() => r(null), ms)
  })
  try {
    return await Promise.race([p, timeout])
  } finally {
    clearTimeout(timer)
  }
}
