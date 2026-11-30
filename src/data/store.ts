import type { Outcome, StoredSubmission, Submission } from './schema'
import { connectArtifactDb } from './stores/artifactDb'
import { connectHttp } from './stores/http'
import { createLocalStore } from './stores/local'

export { StoreError, newSubmissionId } from './storeUtil'

/** Where contributions go. The UI only talks to this interface. */
export interface ContributionStore {
  kind: 'artifact-db' | 'http' | 'local'
  /** Plain words for the UI, e.g. "Saved to this page’s shared database". */
  label: string
  /** The viewer may read everyone's contributions (owner, editors, or the device's own local list). */
  canReadAll: boolean
  /** Set when the viewer can read but not contribute, with the reason in plain words. */
  readOnlyReason?: string
  submit(s: Submission): Promise<{ id: string }>
  mine(): Promise<StoredSubmission[]>
  remove(id: string): Promise<void>
  setOutcomes(id: string, outcomes: Outcome[]): Promise<void>
  all?(): Promise<StoredSubmission[]>
}

/**
 * Picks the best available store: the claude.ai page's shared database when
 * this page runs there with a signed-in viewer, then a self-hosted endpoint
 * when VITE_COLLECT_URL is set at build time, then this device's storage.
 */
export async function connectStore(): Promise<ContributionStore> {
  const db = await connectArtifactDb().catch(() => null)
  if (db) return db
  return connectHttp() ?? createLocalStore()
}
