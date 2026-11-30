import { sizeForLength, sizeRow } from './bont'
import type { FootAnswers, SkaterAnswers } from './types'

export interface SizingResult {
  /** Boot interior length implied by the Bont size, if the size is known. */
  bootLengthMm?: number
  /** Widest foot the size is charted for. */
  bootWidthMm?: number
  /** Foot minus the size's longest charted foot: + means the foot is too long for the boot. */
  lengthDeltaMm?: number
  /** Foot width beyond the charted range: + wider than the max, − narrower than the min, 0 inside. */
  widthDeltaMm?: number
  /** Bont size whose range contains the measured foot. */
  suggestedSize?: number
  verdict: {
    length?: 'short' | 'snug' | 'roomy' | 'long'
    width?: 'narrow' | 'in-range' | 'wide'
  }
  notes: string[]
}

/**
 * Compares the measured foot with the Bont chart row for the boot size.
 * Race boots are meant to be snug: the chart's longest foot for a size is the
 * fit where toes lightly touch the end standing upright.
 */
export function analyseSizing(skater: SkaterAnswers, foot: FootAnswers): SizingResult {
  const row = sizeRow(skater.bootSize)
  const notes: string[] = []
  const out: SizingResult = { verdict: {}, notes }

  if (foot.lengthMm !== undefined) {
    out.suggestedSize = sizeForLength(foot.lengthMm)?.size
  }
  if (!row) return out

  // Interior length: toes just touching at the charted maximum.
  out.bootLengthMm = row.footMax + 2
  out.bootWidthMm = row.widthMax

  if (foot.lengthMm !== undefined) {
    const d = foot.lengthMm - row.footMax
    out.lengthDeltaMm = d
    if (d > 0) {
      out.verdict.length = 'short'
      notes.push(`Foot is ${d} mm longer than the longest foot size ${row.size} is charted for (${row.footMax} mm).`)
    } else if (foot.lengthMm < row.footMin - 5) {
      out.verdict.length = 'long'
      notes.push(
        `Foot is ${row.footMin - foot.lengthMm} mm shorter than the smallest foot size ${row.size} is charted for: the boot is at least a full size big.`,
      )
    } else if (foot.lengthMm < row.footMin) {
      out.verdict.length = 'roomy'
      notes.push(`Foot sits ${row.footMin - foot.lengthMm} mm below the range for size ${row.size}: a little room at the toe.`)
    } else {
      out.verdict.length = 'snug'
    }
  }

  if (foot.widthMm !== undefined) {
    if (foot.widthMm > row.widthMax) {
      out.widthDeltaMm = foot.widthMm - row.widthMax
      out.verdict.width = 'wide'
      notes.push(
        `Forefoot is ${out.widthDeltaMm} mm wider than the widest foot size ${row.size} is charted for (${row.widthMax} mm). The Eclipse comes in one width.`,
      )
    } else if (foot.widthMm < row.widthMin) {
      out.widthDeltaMm = foot.widthMm - row.widthMin
      out.verdict.width = 'narrow'
      notes.push(`Forefoot is ${-out.widthDeltaMm} mm narrower than the charted range for size ${row.size}: expect extra volume.`)
    } else {
      out.widthDeltaMm = 0
      out.verdict.width = 'in-range'
    }
  }
  return out
}
