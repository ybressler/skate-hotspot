import { RAYS, footOutline, lastOutline, type Pt } from './geometry'
import { analyseSizing, type SizingResult } from './sizing'
import { skateLayout, type SkateLayout } from './skate'
import { bootOf, type BootId, type SkateKind } from './equipment'
import type { FramePosition, SessionState, Side } from './types'

export const DEFAULT_FOOT = { lengthMm: 265, widthMm: 100 }

/** Urban cuffs rise about 55 mm higher than a low speed cuff; cuff-rim spots move with them. */
export const URBAN_CUFF_RISE_MM = 55

/** Everything the drawing needs for one foot, in anatomical mm. */
export interface SkateModel {
  side: Side
  kind: SkateKind
  /** Which boot: the 3D view draws each model's own cuff, colours and trim. */
  boot: BootId
  footL: number
  footW: number
  /** True when the skater entered both foot measurements. */
  measured: boolean
  bootL: number
  bootW: number
  sizing: SizingResult
  foot: Pt[]
  last: Pt[]
  layout: SkateLayout
  frame: FramePosition
  /** Frame centreline in anatomical coords at the two mounts. */
  line: { rear: Pt; front: Pt }
}

export function buildSkateModel(session: SessionState, side: Side, frameOverride?: FramePosition): SkateModel {
  const foot = session.feet[side]
  const a = foot.answers
  const footL = a.lengthMm ?? DEFAULT_FOOT.lengthMm
  const footW = a.widthMm ?? DEFAULT_FOOT.widthMm
  const sizing = analyseSizing(session.skater, a)
  // Without a known boot size, draw the boot as a snug fit around the foot.
  const bootL = sizing.bootLengthMm ?? footL + 2
  const bootW = sizing.bootWidthMm ?? footW + 2
  const frame = frameOverride ?? foot.frame
  const layout = skateLayout(session.skater, bootL, frame)
  return {
    side,
    kind: bootOf(session.skater).kind,
    boot: bootOf(session.skater).id,
    footL,
    footW,
    measured: a.lengthMm !== undefined && a.widthMm !== undefined,
    bootL,
    bootW,
    sizing,
    foot: footOutline(footL, footW),
    last: lastOutline(bootL, bootW),
    layout,
    frame,
    line: frameLine(layout, frame),
  }
}

export function frameLine(layout: SkateLayout, frame: FramePosition): { rear: Pt; front: Pt } {
  return {
    rear: [layout.rearMountU, frame.rearMm],
    front: [layout.frontMountU, frame.frontMm],
  }
}

/** Lateral position of the frame centreline at distance u from the heel. */
export function lineVAt(line: { rear: Pt; front: Pt }, u: number): number {
  const [ur, vr] = line.rear
  const [uf, vf] = line.front
  return vr + ((vf - vr) * (u - ur)) / (uf - ur)
}

const TOE_NAMES = ['big toe', '2nd toe', '3rd toe', '4th toe', 'little toe']

/** Describes which toe the frame line points at, the way fitters talk about it. */
export function toeReadout(model: SkateModel, line = model.line): string {
  const tips = RAYS.map((r) => r.tip[1] * model.footW)
  const v = lineVAt(line, model.footL * 0.97)
  for (let i = 0; i < tips.length; i++) {
    if (Math.abs(v - tips[i]) <= 2.5) return `under the ${TOE_NAMES[i]}`
    if (i < tips.length - 1 && v > tips[i] && v < tips[i + 1]) {
      return `between the ${TOE_NAMES[i]} and ${TOE_NAMES[i + 1]}`
    }
  }
  return v < tips[0] ? 'inside the big toe' : 'outside the little toe'
}
