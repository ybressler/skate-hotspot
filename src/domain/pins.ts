import type { PainMark, PinPoint, ZoneId } from './types'
import { ZONE_BY_ID, type ViewId } from './zones'

/**
 * Pins: marks dropped anywhere on the 3D boot, for pain that isn't on one of the spots.
 * Each pin is named after, and diagnosed as, the spot nearest to it.
 */

/** Most pins one skate can carry, on top of one mark per spot. */
export const MAX_PINS = 6

/** Where a pin can be: the boot (and an urban cuff) with a margin, in PinPoint units. */
export const PIN_RANGE = {
  u: [-0.15, 1.15],
  v: [-0.8, 0.8],
  h: [-20, 240],
} as const

export const PIN_VIEWS = ['plan', 'medial', 'lateral', 'rear'] as const satisfies readonly ViewId[]

/** A spot's name, or "Pin near <spot>" for a pin. */
export function markName(m: Pick<PainMark, 'zone' | 'pin'>): string {
  const name = ZONE_BY_ID[m.zone].name
  return m.pin ? `Pin near ${name}` : name
}

/** The mark on the spot itself; pins near it don't count. */
export function spotMark(marks: readonly PainMark[], zone: ZoneId): PainMark | undefined {
  return marks.find((m) => m.zone === zone && !m.pin)
}

export function pinCount(marks: readonly PainMark[]): number {
  return marks.reduce((n, m) => n + (m.pin ? 1 : 0), 0)
}

/** Whether a mark shows in a drawing view: a spot in each view it has a place in, a pin in its own. */
export function markInView(m: PainMark, view: ViewId): boolean {
  return m.pin ? m.pin.view === view : !!ZONE_BY_ID[m.zone].at[view]
}

/** A pin's position in a drawing view, in the units that view's spot placements use (see zones.ts). */
export function pinAt(pin: PinPoint, view: ViewId): readonly [number, number] {
  if (view === 'plan') return [pin.u, pin.v]
  if (view === 'rear') return [pin.v, pin.h]
  return [pin.u, pin.h]
}
