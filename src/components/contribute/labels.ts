import type { Sensation, Side } from '../../domain/types'
import { HYPOTHESES } from '../../engine/knowledge'

export const SENSATION_LABEL: Record<Sensation, string> = {
  pressure: 'pressure',
  sharp: 'sharp',
  numb: 'numb',
  burning: 'burning',
  rubbing: 'rubbing',
  cramp: 'cramp',
}

export const sideName = (s: Side) => (s === 'R' ? 'Right' : 'Left')

const TITLES = new Map(HYPOTHESES.map((h) => [h.id, h.title]))

/** Readable title for a finding id; ids from older rule versions fall back to the id itself. */
export function findingTitle(id: string): string {
  return TITLES.get(id) ?? id
}

export function monthLabel(month: string): string {
  const [y, m] = month.split('-').map(Number)
  if (!y || !m) return month
  return new Intl.DateTimeFormat(undefined, { month: 'short', year: 'numeric', timeZone: 'UTC' }).format(Date.UTC(y, m - 1, 1))
}
