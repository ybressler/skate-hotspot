import type { Sensation, ZoneId } from '../domain/types'
import { ZONES } from '../domain/zones'
import { CAUSES, type Cause, type StoredSubmission } from './schema'

export interface ZoneStat {
  count: number
  /** Marks at severity 1, 2 and 3. */
  bySeverity: [number, number, number]
  bySensation: Partial<Record<Sensation, number>>
}

export interface OutcomeStat {
  title: string
  helped: number
  partly: number
  noChange: number
  worse: number
  tooEarly: number
}

export interface Aggregate {
  count: number
  /** `pins`: how many of the marks were pins dropped in 3D (each also counts under its nearest spot). */
  marks: { L: number; R: number; total: number; pins: number }
  zones: Record<ZoneId, ZoneStat>
  /** Zones by number of marks, most first; zones never marked are left out. */
  zoneRanking: { zone: ZoneId; count: number }[]
  /** How often each hypothesis was the leading finding for a foot with marks. */
  leadingFindings: { id: string; count: number }[]
  causes: Record<Cause, number>
  outcomes: Record<string, OutcomeStat>
  sizes: { size: number; count: number }[]
}

/** Summary of many submissions for the owner's dashboard. Pure. */
export function aggregate(stored: StoredSubmission[]): Aggregate {
  const zones = Object.fromEntries(
    ZONES.map((z) => [z.id, { count: 0, bySeverity: [0, 0, 0], bySensation: {} } satisfies ZoneStat]),
  ) as Record<ZoneId, ZoneStat>
  const marks = { L: 0, R: 0, total: 0, pins: 0 }
  const leading = new Map<string, number>()
  const causes = Object.fromEntries(CAUSES.map((c) => [c, 0])) as Record<Cause, number>
  const outcomes: Record<string, OutcomeStat> = {}
  const sizes = new Map<number, number>()

  for (const { submission: s } of stored) {
    if (s.boot.size !== undefined) sizes.set(s.boot.size, (sizes.get(s.boot.size) ?? 0) + 1)
    for (const c of s.why.causes) causes[c]++
    for (const side of ['L', 'R'] as const) {
      const foot = s.feet[side]
      marks[side] += foot.marks.length
      for (const m of foot.marks) {
        if (m.pin) marks.pins++
        const z = zones[m.zone]
        if (!z) continue
        z.count++
        z.bySeverity[m.severity - 1]++
        z.bySensation[m.sensation] = (z.bySensation[m.sensation] ?? 0) + 1
      }
      const top = foot.diagnosis.topFindings[0]
      if (foot.marks.length && top) leading.set(top.id, (leading.get(top.id) ?? 0) + 1)
    }
    for (const o of s.outcomes) {
      const key = o.actionId.split(':')[0]
      const stat = (outcomes[key] ??= { title: o.title, helped: 0, partly: 0, noChange: 0, worse: 0, tooEarly: 0 })
      if (o.result === 'helped') stat.helped++
      else if (o.result === 'partly') stat.partly++
      else if (o.result === 'no-change') stat.noChange++
      else if (o.result === 'worse') stat.worse++
      else stat.tooEarly++
    }
  }
  marks.total = marks.L + marks.R

  return {
    count: stored.length,
    marks,
    zones,
    zoneRanking: ZONES.map((z) => ({ zone: z.id, count: zones[z.id].count }))
      .filter((r) => r.count > 0)
      .sort((a, b) => b.count - a.count || a.zone.localeCompare(b.zone)),
    leadingFindings: [...leading.entries()]
      .map(([id, count]) => ({ id, count }))
      .sort((a, b) => b.count - a.count || a.id.localeCompare(b.id)),
    causes,
    outcomes,
    sizes: [...sizes.entries()].map(([size, count]) => ({ size, count })).sort((a, b) => a.size - b.size),
  }
}
