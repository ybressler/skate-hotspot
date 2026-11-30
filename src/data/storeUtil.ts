/** An error whose message is safe and useful to show the viewer as-is. */
export class StoreError extends Error {
  readonly code: string
  constructor(code: string, message: string) {
    super(message)
    this.name = 'StoreError'
    this.code = code
  }
}

/** The shape of ids made by newSubmissionId. */
export const SUBMISSION_ID = /^s_[a-z0-9]{1,16}$/

/** Short random id for a submission. Not derived from anything about the person. */
export function newSubmissionId(): string {
  const bytes = new Uint8Array(8)
  crypto.getRandomValues(bytes)
  return 's_' + [...bytes].map((b) => b.toString(36).padStart(2, '0')).join('').slice(0, 12)
}
