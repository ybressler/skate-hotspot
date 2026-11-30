import { SCHEMA_VERSION, monthOf, type StoredSubmission } from './schema'

/** A self-describing JSON export of collected submissions. */
export function exportJson(stored: StoredSubmission[], now = new Date()): string {
  return JSON.stringify(
    { format: 'skate-hotspot-contributions', schemaVersion: SCHEMA_VERSION, exportedMonth: monthOf(now), count: stored.length, submissions: stored },
    null,
    2,
  )
}

export type SaveResult = 'saved' | 'declined' | 'busy' | 'unavailable'

/**
 * Offers a file to the viewer: through the claude.ai `downloads` capability
 * when the page runs there, otherwise with a plain browser download (local dev).
 * Call it from a click handler.
 */
export async function saveFile(filename: string, data: string): Promise<SaveResult> {
  const runtime = typeof window === 'undefined' ? undefined : window.claude
  if (runtime?.use) {
    const downloads = await Promise.race([runtime.use('downloads'), new Promise<null>((r) => setTimeout(() => r(null), 3000))])
    if (downloads) {
      try {
        await downloads.save({ filename, data })
        return 'saved'
      } catch (e) {
        const code = e && typeof e === 'object' && 'code' in e ? String((e as { code: unknown }).code) : ''
        if (code === 'declined') return 'declined'
        if (code === 'rate_limited') return 'busy'
        return 'unavailable'
      }
    }
    // Framed by claude.ai without downloads: a browser download would be blocked by the sandbox.
    return 'unavailable'
  }
  try {
    const url = URL.createObjectURL(new Blob([data], { type: 'application/json' }))
    const a = document.createElement('a')
    a.href = url
    a.download = filename
    a.click()
    setTimeout(() => URL.revokeObjectURL(url), 1000)
    return 'saved'
  } catch {
    return 'unavailable'
  }
}
