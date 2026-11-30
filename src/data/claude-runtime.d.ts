/**
 * The slice of the claude.ai artifact runtime (`window.claude`) the data layer
 * uses: `db`, `user` and `downloads`. Shapes follow runtime contract 0.2.99.
 * Outside a claude.ai viewer `window.claude` is absent.
 */

export interface RuntimeDocSnapshot {
  id: string
  exists: boolean
  data(): Record<string, unknown> | undefined
}

export interface RuntimeDocRef {
  id: string
  path: string
  get(): Promise<RuntimeDocSnapshot>
  set(data: Record<string, unknown>): Promise<void>
  delete(): Promise<void>
}

export interface RuntimeQuerySnapshot {
  docs: RuntimeDocSnapshot[]
  size: number
  empty: boolean
}

export interface RuntimeCollectionRef {
  path: string
  get(): Promise<RuntimeQuerySnapshot>
  doc(id?: string): RuntimeDocRef
}

export interface RuntimeDb {
  doc(path: string): RuntimeDocRef
  collection(path: string): RuntimeCollectionRef
}

export interface RuntimeDbError {
  code: string
  message: string
}

export interface RuntimeUser {
  id(): Promise<string | null>
  isOwner(): Promise<boolean>
  canEdit(): Promise<boolean>
  can(capability: string): Promise<boolean | null>
}

export interface RuntimeDownloads {
  save(request: { filename: string; data: string | Blob }): Promise<{ status: 'saved' | 'delivered' }>
}

export interface RuntimeCapabilities {
  db: RuntimeDb
  user: RuntimeUser
  downloads: RuntimeDownloads
}

export interface ClaudeRuntime {
  use<K extends keyof RuntimeCapabilities>(name: K): Promise<RuntimeCapabilities[K] | null>
}

declare global {
  interface Window {
    claude?: ClaudeRuntime
  }
}
