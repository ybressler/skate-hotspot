import type { PainMark, Side, ZoneId } from '../domain/types'
import { ZONES } from '../domain/zones'
import { LEG_FAULTS, SCENARIOS, pose, type FaultSide, type LegPose, type Pose, type ScenarioId } from './kinematics'

export type ZoneLoad = Record<ZoneId, number>

const clamp = (v: number, lo = 0, hi = 1) => Math.min(hi, Math.max(lo, v))

/**
 * Turns one leg's pose into relative load on each spot (0–1). The mappings
 * mirror the diagnosis rules: edge angle splits load between the inner and outer
 * walls, push shifts it to the heel and inner forefoot (normal), the boot rolling
 * under the shin loads the opposite top cuff (Nettracing), a lifted heel rubs
 * the heel counter, and a set-down on the rear wheel hits the heel pad.
 * Illustrative, not measured pressure.
 */
export function legLoad(leg: LegPose, scenario: ScenarioId): ZoneLoad {
  const scn = SCENARIOS[scenario]
  const w = leg.weight
  const F = w * (1 + 0.5 * leg.push)
  const m = clamp(0.5 + leg.edge / 55, 0.05, 0.95)
  const heelUp = clamp(-leg.skate.pitchDeg / 12)
  const heelFirst = clamp(leg.skate.pitchDeg / 6)
  const sitBack = scenario === 'sit-back' ? 0.2 : 0
  const fwd = clamp(0.38 + 0.26 * leg.push + 0.35 * heelUp - sitBack - 0.15 * heelFirst, 0.05, 0.98)
  const heel = 1 - fwd
  // Good form already shows a few degrees of relative tilt in the glide, so only the excess counts.
  const cin = clamp((leg.collapse - 6) / 12)
  // Rolling out means the boot is on its outside edge; a knee falling in over a flat boot is valgus instead.
  const cout = leg.edge < 0 ? clamp((-leg.collapse - 6) / 12) : 0
  const valgus = clamp((leg.valgus - 4) / 10)
  const landing = leg.phase === 'Set-down' ? 1 : 0

  const z = Object.fromEntries(ZONES.map((zz) => [zz.id, 0])) as ZoneLoad
  z['heel-bottom'] = clamp(F * heel * 0.9 + landing * w * (0.25 + 0.75 * clamp(sitBack * 5 + heelFirst)))
  z.ball = clamp(F * fwd * 0.75)
  z.met1 = clamp(F * fwd * m * 1.25)
  z.met5 = clamp(F * fwd * (1 - m) * 1.25)
  z.navicular = clamp(F * m * 0.45 + w * (cin * 0.6 + valgus * 0.6))
  z.arch = clamp(F * m * 0.3 + w * (cin * 0.5 + valgus * 0.6))
  z.met1 = clamp(z.met1 + w * valgus * 0.25)
  z['met5-base'] = clamp(F * (1 - m) * 0.45 + w * cout * 0.5)
  z['toe-tips'] = clamp(F * (fwd - 0.68) * 3.2)
  z['toe-tops'] = clamp(F * (fwd - 0.78) * 2)
  z['med-malleolus'] = clamp(w * (cin * 0.9 + valgus * 0.4))
  z['lat-malleolus'] = clamp(w * cout * 0.9)
  z['cuff-outer'] = clamp(w * cin)
  z['cuff-inner'] = clamp(w * Math.max(cout, valgus * 0.8))
  z['cuff-front'] = clamp(w * scn.tongue + w * clamp((leg.shinLean - 50) / 15) * 0.4)
  z.instep = clamp(w * scn.tongue * 0.6 + w * clamp((leg.shinLean - 48) / 20) * 0.3)
  z['heel-sides'] = clamp(heelUp * Math.max(w, 0.4))
  z['heel-back'] = clamp(heelUp * Math.max(w, 0.4) * 0.6)
  z.achilles = clamp(w * clamp((32 - leg.shinLean) / 14) * 0.5 + (scenario === 'sit-back' ? w * 0.25 : 0))
  return z
}

export function poseLoads(p: Pose, scenario: ScenarioId): Record<Side, ZoneLoad> {
  return { L: legLoad(p.legs.L, scenario), R: legLoad(p.legs.R, scenario) }
}

const SAMPLES = 96
const doseCache = new Map<string, Record<Side, ZoneLoad>>()

/** Average load per spot over a whole stride cycle, with a leg fault on one or both skates. */
export function cycleDose(scenario: ScenarioId, side: FaultSide = 'both'): Record<Side, ZoneLoad> {
  const key = `${scenario}|${side}`
  const hit = doseCache.get(key)
  if (hit) return hit
  const acc: Record<Side, ZoneLoad> = {
    L: Object.fromEntries(ZONES.map((z) => [z.id, 0])) as ZoneLoad,
    R: Object.fromEntries(ZONES.map((z) => [z.id, 0])) as ZoneLoad,
  }
  for (let i = 0; i < SAMPLES; i++) {
    const loads = poseLoads(pose(scenario, i / SAMPLES, { side }), scenario)
    for (const side of ['L', 'R'] as Side[]) for (const z of ZONES) acc[side][z.id] += loads[side][z.id] / SAMPLES
  }
  doseCache.set(key, acc)
  return acc
}

/** Per-cycle samples for sparklines: knee angle and edge angle per leg. */
export function cycleSeries(scenario: ScenarioId, side: FaultSide = 'both', n = 64) {
  const out = { kneeR: [] as number[], kneeL: [] as number[], edgeR: [] as number[], edgeL: [] as number[] }
  for (let i = 0; i < n; i++) {
    const p = pose(scenario, i / n, { side })
    out.kneeR.push(p.legs.R.kneeAngle)
    out.kneeL.push(p.legs.L.kneeAngle)
    out.edgeR.push(p.legs.R.edge)
    out.edgeL.push(p.legs.L.edge)
  }
  return out
}

export interface FormMatch {
  id: ScenarioId
  /** The skate(s) the fault best explains. */
  side: FaultSide
  /** 0–1: how much of your marked pain this form loads beyond good form. */
  score: number
  /** Your marked spots it loads most, strongest first. */
  spots: { side: Side; zone: ZoneId; extra: number }[]
}

/**
 * How much a mark can be explained by form at all. Pain felt standing still is
 * boot shape, not movement, so it counts for less; corner-only pain counts mainly
 * toward the corner form.
 */
function markWeight(m: PainMark, id: ScenarioId): number {
  const still = m.moments.includes('standing') || m.onset === 'immediate'
  let w = m.severity * (still ? 0.3 : 1)
  const cornerOnly = m.moments.length > 0 && m.moments.every((x) => x === 'corners')
  if (id === 'corner' && m.moments.length > 0 && !m.moments.includes('corners')) w *= 0.3
  if (id !== 'corner' && cornerOnly) w *= 0.5
  return w
}

/**
 * Ranks forms by how well they explain the skater's marks: for each marked spot,
 * the extra cycle load the form puts there compared with good form, weighted by
 * severity and timing. Deterministic.
 */
export function matchForms(marks: Record<Side, PainMark[]>, ids: ScenarioId[]): FormMatch[] {
  const good = cycleDose('good')
  const total = (['L', 'R'] as Side[]).reduce((s, side) => s + marks[side].reduce((a, m) => a + m.severity, 0), 0)
  if (!total) return []
  const scoreFor = (id: ScenarioId, side: FaultSide) => {
    const dose = cycleDose(id, side)
    const spots: FormMatch['spots'] = []
    let sum = 0
    for (const s of ['L', 'R'] as Side[]) {
      for (const m of marks[s]) {
        const extra = Math.max(0, dose[s][m.zone] - good[s][m.zone])
        // Scale so a strong extra load (~0.35 of a cycle) counts fully.
        const v = Math.min(1, extra / 0.35)
        sum += v * markWeight(m, id)
        if (v > 0.05) spots.push({ side: s, zone: m.zone, extra: v })
      }
    }
    spots.sort((a, b) => b.extra - a.extra)
    return { id, side, score: sum / total, spots }
  }
  return ids
    .filter((id) => id !== 'good')
    .map((id) => {
      // Leg faults are tried on each skate and on both; a one-sided fault wins unless both is clearly better.
      const options = LEG_FAULTS.includes(id) ? (['R', 'L', 'both'] as FaultSide[]) : (['both'] as FaultSide[])
      return options
        .map((side) => scoreFor(id, side))
        .reduce((best, m) => (m.score > best.score + (m.side === 'both' ? 0.02 : 0) ? m : best))
    })
    .sort((a, b) => b.score - a.score || a.id.localeCompare(b.id))
}
