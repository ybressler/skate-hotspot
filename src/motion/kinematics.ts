/**
 * Procedural inline speed-skating stroke, in metres.
 *
 * Frame: x forward, y up, z to the skater's right. The "travel frame" moves
 * forward with the skater, so a gliding skate stays put in x while it rolls.
 * Each skate is posed first (anchored to the ground through its wheels) and the
 * leg is then solved to it with two-bone IK, so the wheels never float or sink.
 *
 * This is an illustrative model built from coaching descriptions of the stroke
 * (set down under the hip on the outside edge, glide, push sideways rolling to the
 * inside edge, recover), not motion-capture data.
 */

import { DEFAULT_BOOT, WHEELS, type BootId, type SkateKind, type WheelSetup } from '../domain/equipment'

export type ScenarioId = 'good' | 'ankle-in' | 'ankle-out' | 'toe-push' | 'sit-back' | 'upright' | 'knees-in' | 'corner'

/** Which skate a fault is applied to. Body-wide forms (posture, corners) always apply to both. */
export type FaultSide = 'L' | 'R' | 'both'

/** Faults that live in one leg and can be shown on one skate only. */
export const LEG_FAULTS: ScenarioId[] = ['ankle-in', 'ankle-out', 'toe-push', 'knees-in']

/** Skate geometry for the chosen wheels, in metres. */
export interface Geo {
  kind: SkateKind
  /** Which boot is drawn: each Bont model has its own cuff, colours and trim. */
  boot: BootId
  setup: WheelSetup
  wheelX: number[]
  wheelR: number
  frameTop: number
  insoleY: number
  /** Ankle joint above the wheel contact line when the skate is flat. */
  ankleHeight: number
}

/**
 * Wheels are centred under the boot at the frame's axle spacing, with the frame's top at its
 * deck height above them. Urban soles sit a little higher off the frame.
 */
export function geoFor(setup: WheelSetup, kind: SkateKind, boot: BootId = kind === 'urban' ? 'urban' : DEFAULT_BOOT): Geo {
  const { count, d, pitch, deck } = WHEELS[setup]
  const wheelX = Array.from({ length: count }, (_, i) => ((i - (count - 1) / 2) * pitch) / 1000)
  const frameTop = (d + deck) / 1000
  const insoleY = frameTop + (kind === 'urban' ? 0.018 : 0.013)
  return { kind, boot, setup, wheelX, wheelR: d / 2000, frameTop, insoleY, ankleHeight: insoleY + 0.074 }
}

export const DEFAULT_GEO = geoFor('4x110', 'speed')

export type Vec3 = [number, number, number]
export type LegPhase = 'Set-down' | 'Glide' | 'Push' | 'Recovery'

/** Keyframes [phase 0–1, value]; the curve is periodic. */
type Keys = [number, number][]

export interface LegTrack {
  x: Keys
  /** Distance outward from the centreline (sign applied per leg), or signed z in corner mode. */
  z: Keys
  lift: Keys
  /** Toe-out, degrees. */
  yaw: Keys
  /** Edge angle, degrees: + inside edge, − outside edge. */
  roll: Keys
  /** Degrees: + toe up (heel first), − heel up (toe push). */
  pitch: Keys
}

export interface Scenario {
  id: ScenarioId
  hipHeight: number
  hipBack: number
  /** Trunk angle above horizontal, degrees. */
  trunk: number
  /** Knee pole rotated inward, degrees (knees falling inside the toes). */
  kneeIn: number
  /** Whole-body lean toward the inside of a left turn, degrees. */
  lean: number
  /** Extra load of the shin on the tongue (upright posture), 0–1. */
  tongue: number
  signedZ: boolean
  right: LegTrack
  left: LegTrack
}

/* ------------------------------------------------------------------ */
/* Body                                                                */
/* ------------------------------------------------------------------ */

export const BODY = {
  thigh: 0.44,
  shank: 0.43,
  hipHalfWidth: 0.09,
  torso: 0.5,
  shoulderHalfWidth: 0.19,
  upperArm: 0.3,
  forearm: 0.27,
  /** Ankle sits behind the frame centre. */
  ankleBack: 0.07,
} as const

export const CYCLE_SECONDS = 1.6

/* ------------------------------------------------------------------ */
/* Scenarios                                                           */
/* ------------------------------------------------------------------ */

const GOOD_TRACK: LegTrack = {
  x: [
    [0, 0.04],
    [0.25, 0.01],
    [0.45, -0.02],
    [0.68, -0.12],
    [0.8, -0.2],
    [0.92, -0.06],
  ],
  z: [
    [0, 0.05],
    [0.25, 0.09],
    [0.45, 0.15],
    [0.58, 0.38],
    [0.68, 0.6],
    [0.8, 0.42],
    [0.92, 0.14],
  ],
  lift: [
    [0, 0],
    [0.66, 0],
    [0.72, 0.03],
    [0.82, 0.09],
    [0.93, 0.03],
    [0.985, 0],
  ],
  yaw: [
    [0, 4],
    [0.45, 8],
    [0.68, 18],
    [0.85, 8],
  ],
  roll: [
    [0, -6],
    [0.15, 0],
    [0.4, 4],
    [0.55, 20],
    [0.68, 38],
    [0.8, 10],
    [0.95, -4],
  ],
  pitch: [
    [0, 0],
    [0.5, 0],
  ],
}

function track(overrides: Partial<LegTrack>): LegTrack {
  return { ...GOOD_TRACK, ...overrides }
}

const base = { hipHeight: 0.86, hipBack: -0.13, trunk: 28, kneeIn: 0, lean: 0, tongue: 0, signedZ: false }

export const SCENARIOS: Record<ScenarioId, Scenario> = {
  good: { id: 'good', ...base, right: GOOD_TRACK, left: GOOD_TRACK },
  'ankle-in': (() => {
    const t = track({
      roll: [
        [0, 5],
        [0.15, 12],
        [0.4, 14],
        [0.55, 26],
        [0.68, 40],
        [0.8, 12],
        [0.95, 6],
      ],
    })
    return { id: 'ankle-in', ...base, kneeIn: 8, right: t, left: t } satisfies Scenario
  })(),
  'ankle-out': (() => {
    const t = track({
      roll: [
        [0, -15],
        [0.15, -14],
        [0.4, -11],
        [0.55, 8],
        [0.68, 28],
        [0.8, -2],
        [0.95, -12],
      ],
    })
    return { id: 'ankle-out', ...base, right: t, left: t } satisfies Scenario
  })(),
  'toe-push': (() => {
    const t = track({
      x: [
        [0, 0.04],
        [0.25, 0.01],
        [0.45, -0.04],
        [0.68, -0.34],
        [0.8, -0.3],
        [0.92, -0.08],
      ],
      z: [
        [0, 0.05],
        [0.25, 0.09],
        [0.45, 0.13],
        [0.58, 0.26],
        [0.68, 0.38],
        [0.8, 0.3],
        [0.92, 0.12],
      ],
      pitch: [
        [0, 0],
        [0.55, 0],
        [0.66, -14],
        [0.74, -8],
        [0.85, 0],
      ],
      roll: [
        [0, -4],
        [0.15, 0],
        [0.4, 4],
        [0.55, 14],
        [0.68, 22],
        [0.8, 6],
        [0.95, -3],
      ],
    })
    return { id: 'toe-push', ...base, right: t, left: t } satisfies Scenario
  })(),
  'sit-back': (() => {
    const t = track({
      x: [
        [0, 0.15],
        [0.25, 0.06],
        [0.45, 0.0],
        [0.68, -0.1],
        [0.8, -0.16],
        [0.92, 0.04],
      ],
      pitch: [
        [0, 7],
        [0.08, 0],
        [0.9, 0],
        [0.97, 5],
      ],
    })
    return { id: 'sit-back', ...base, hipBack: -0.26, trunk: 42, right: t, left: t } satisfies Scenario
  })(),
  upright: (() => {
    const t = track({
      z: [
        [0, 0.05],
        [0.25, 0.08],
        [0.45, 0.13],
        [0.58, 0.3],
        [0.68, 0.46],
        [0.8, 0.34],
        [0.92, 0.12],
      ],
    })
    return { id: 'upright', ...base, hipHeight: 0.98, hipBack: -0.06, trunk: 22, tongue: 0.55, right: t, left: t } satisfies Scenario
  })(),
  'knees-in': (() => {
    const t = track({
      roll: [
        [0, 2],
        [0.15, 7],
        [0.4, 9],
        [0.55, 22],
        [0.68, 38],
        [0.8, 10],
        [0.95, 2],
      ],
    })
    return { id: 'knees-in', ...base, kneeIn: 28, right: t, left: t } satisfies Scenario
  })(),
  corner: {
    id: 'corner',
    ...base,
    hipHeight: 0.83,
    lean: 22,
    signedZ: true,
    // Right leg: push out to the right on the inside edge, then cross over in front.
    right: {
      x: [
        [0, 0.12],
        [0.3, 0.02],
        [0.62, -0.1],
        [0.78, -0.02],
        [0.9, 0.16],
      ],
      z: [
        [0, -0.16],
        [0.3, -0.06],
        [0.5, 0.12],
        [0.62, 0.32],
        [0.78, 0.18],
        [0.9, -0.12],
      ],
      lift: [
        [0, 0],
        [0.6, 0],
        [0.68, 0.04],
        [0.8, 0.11],
        [0.92, 0.04],
        [0.98, 0],
      ],
      yaw: [
        [0, -6],
        [0.4, 4],
        [0.62, 14],
        [0.85, -4],
      ],
      roll: [
        [0, 18],
        [0.3, 22],
        [0.5, 30],
        [0.62, 36],
        [0.8, 14],
      ],
      pitch: [
        [0, 0],
        [0.5, 0],
      ],
    },
    // Left leg: glide on the outside edge, push under the body to the right (crossunder).
    left: {
      x: [
        [0, 0.06],
        [0.3, 0.0],
        [0.62, -0.08],
        [0.78, -0.16],
        [0.92, -0.02],
      ],
      z: [
        [0, -0.36],
        [0.3, -0.3],
        [0.5, -0.12],
        [0.64, 0.08],
        [0.8, -0.14],
        [0.93, -0.32],
      ],
      lift: [
        [0, 0],
        [0.62, 0],
        [0.7, 0.05],
        [0.8, 0.08],
        [0.92, 0.03],
        [0.98, 0],
      ],
      yaw: [
        [0, 2],
        [0.5, -6],
        [0.64, -10],
        [0.85, 0],
      ],
      // Negative = outside edge for the left skate, which is the inside of a left turn.
      roll: [
        [0, -20],
        [0.3, -22],
        [0.5, -28],
        [0.64, -32],
        [0.8, -16],
      ],
      pitch: [
        [0, 0],
        [0.5, 0],
      ],
    },
  },
}

/* ------------------------------------------------------------------ */
/* Interpolation                                                       */
/* ------------------------------------------------------------------ */

/** Periodic monotone cubic (Fritsch–Carlson): smooth, no overshoot between keys. */
export function sample(keys: Keys, p: number): number {
  const n = keys.length
  if (n === 1) return keys[0][1]
  const t = ((p % 1) + 1) % 1
  // Extend periodically so every segment has neighbours.
  const ext: Keys = [[keys[n - 1][0] - 1, keys[n - 1][1]], ...keys, [keys[0][0] + 1, keys[0][1]], [keys[1][0] + 1, keys[1][1]]]
  let i = 0
  while (i < ext.length - 2 && !(t >= ext[i][0] && t < ext[i + 1][0])) i++
  const [x0, y0] = ext[i]
  const [x1, y1] = ext[i + 1]
  const prev = ext[i - 1] ?? [x0 - (x1 - x0), y0]
  const next = ext[i + 2] ?? [x1 + (x1 - x0), y1]
  const h = x1 - x0
  const d0 = (y0 - prev[1]) / (x0 - prev[0])
  const d1 = (y1 - y0) / h
  const d2 = (next[1] - y1) / (next[0] - x1)
  const m0 = tangent(d0, d1)
  const m1 = tangent(d1, d2)
  const s = (t - x0) / h
  const s2 = s * s
  const s3 = s2 * s
  return (2 * s3 - 3 * s2 + 1) * y0 + (s3 - 2 * s2 + s) * h * m0 + (-2 * s3 + 3 * s2) * y1 + (s3 - s2) * h * m1
}

function tangent(a: number, b: number) {
  if (a * b <= 0) return 0
  return (2 * a * b) / (a + b)
}

/* ------------------------------------------------------------------ */
/* Pose                                                                */
/* ------------------------------------------------------------------ */

export interface SkatePose {
  /** Wheel contact centre (y = 0 when on the ground). */
  contact: Vec3
  yawDeg: number
  rollDeg: number
  pitchDeg: number
  /** Rotation matrix rows (skate local → world), row-major 3×3. */
  rot: number[]
  onGround: boolean
}

export interface LegPose {
  side: 'L' | 'R'
  phase: LegPhase
  /** 0–1 through the push, 0 elsewhere. */
  push: number
  skate: SkatePose
  hip: Vec3
  knee: Vec3
  ankle: Vec3
  kneeAngle: number
  /** Edge angle (+ inside). */
  edge: number
  /** Shank leaning laterally relative to the boot: + means the boot has collapsed inward under the leg. */
  collapse: number
  /** Shank forward lean from vertical, degrees. */
  shinLean: number
  /** Knee displaced inside the hip–ankle line, degrees (+ = knee falling in). */
  valgus: number
  weight: number
}

export interface Pose {
  t: number
  pelvis: Vec3
  chest: Vec3
  head: Vec3
  shoulders: [Vec3, Vec3]
  elbows: [Vec3, Vec3]
  hands: [Vec3, Vec3]
  legs: { L: LegPose; R: LegPose }
  trunkDeg: number
  leanDeg: number
}

const DEG = Math.PI / 180

export function legPhase(scn: Scenario, p: number): { phase: LegPhase; push: number } {
  const pp = ((p % 1) + 1) % 1
  const [pushStart, pushEnd] = scn.id === 'corner' ? [0.4, 0.64] : [0.45, 0.68]
  if (pp < 0.06) return { phase: 'Set-down', push: 0 }
  if (pp < pushStart) return { phase: 'Glide', push: 0 }
  if (pp < pushEnd) return { phase: 'Push', push: (pp - pushStart) / (pushEnd - pushStart) }
  return { phase: 'Recovery', push: 0 }
}

/** Rotation: roll about local x first, then pitch about local z, then yaw about y. */
function rotation(yaw: number, pitch: number, roll: number): number[] {
  const [cy, sy] = [Math.cos(yaw), Math.sin(yaw)]
  const [cp, sp] = [Math.cos(pitch), Math.sin(pitch)]
  const [cr, sr] = [Math.cos(roll), Math.sin(roll)]
  // Ry · Rz · Rx
  const Ry = [cy, 0, sy, 0, 1, 0, -sy, 0, cy]
  const Rz = [cp, -sp, 0, sp, cp, 0, 0, 0, 1]
  const Rx = [1, 0, 0, 0, cr, -sr, 0, sr, cr]
  return mul(mul(Ry, Rz), Rx)
}

function mul(a: number[], b: number[]): number[] {
  const o = new Array(9).fill(0)
  for (let r = 0; r < 3; r++) for (let c = 0; c < 3; c++) for (let k = 0; k < 3; k++) o[r * 3 + c] += a[r * 3 + k] * b[k * 3 + c]
  return o
}

export function apply(m: number[], v: Vec3): Vec3 {
  return [m[0] * v[0] + m[1] * v[1] + m[2] * v[2], m[3] * v[0] + m[4] * v[1] + m[5] * v[2], m[6] * v[0] + m[7] * v[1] + m[8] * v[2]]
}
function applyT(m: number[], v: Vec3): Vec3 {
  return [m[0] * v[0] + m[3] * v[1] + m[6] * v[2], m[1] * v[0] + m[4] * v[1] + m[7] * v[2], m[2] * v[0] + m[5] * v[1] + m[8] * v[2]]
}
const add = (a: Vec3, b: Vec3): Vec3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]]
const sub = (a: Vec3, b: Vec3): Vec3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]]
const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k]
const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2]
const len = (a: Vec3) => Math.hypot(a[0], a[1], a[2])
const norm = (a: Vec3): Vec3 => scale(a, 1 / (len(a) || 1))

function skatePose(scn: Scenario, track: LegTrack, s: 1 | -1, p: number, geo: Geo): SkatePose {
  const x = sample(track.x, p)
  const zRaw = sample(track.z, p)
  const z = scn.signedZ ? zRaw : s * zRaw
  const lift = Math.max(0, sample(track.lift, p))
  const yawDeg = sample(track.yaw, p)
  const rollDeg = sample(track.roll, p)
  const pitchDeg = sample(track.pitch, p)
  // Toe-out turns the right skate toward +z; inside edge tilts its top toward the body.
  const rot = rotation(-s * yawDeg * DEG, pitchDeg * DEG, -s * rollDeg * DEG)
  // Keep the lowest wheel on the ground (a pitched skate pivots on its end wheel).
  const minY = Math.min(...geo.wheelX.map((wx) => apply(rot, [wx, 0, 0])[1]))
  const onGround = lift < 0.004
  const y = (onGround ? 0 : lift) - minY
  return { contact: [x, y, z], yawDeg, rollDeg, pitchDeg, rot, onGround }
}

/** Two-bone IK: knee position for hip → ankle with segment lengths a, b, bending toward `pole`. */
export function solveKnee(hip: Vec3, ankle: Vec3, a: number, b: number, pole: Vec3): Vec3 {
  const D = sub(ankle, hip)
  const dist = Math.min(Math.max(len(D), Math.abs(a - b) + 1e-3), a + b - 1e-3)
  const u = norm(D)
  const cosA = (a * a + dist * dist - b * b) / (2 * a * dist)
  const sinA = Math.sqrt(Math.max(0, 1 - cosA * cosA))
  const w = norm(sub(pole, scale(u, dot(pole, u))))
  return add(hip, add(scale(u, a * cosA), scale(w, a * sinA)))
}

function angleAt(a: Vec3, joint: Vec3, b: Vec3): number {
  const u = norm(sub(a, joint))
  const v = norm(sub(b, joint))
  return Math.acos(Math.min(1, Math.max(-1, dot(u, v)))) / DEG
}

export interface PoseOptions {
  /** 0 = arms swinging, 1 = hands on the back; values between blend the two. */
  arms?: number
  geo?: Geo
  /** Which skate a leg fault applies to. */
  side?: FaultSide
}

export function pose(scenarioId: ScenarioId, t: number, opts: PoseOptions = {}): Pose {
  const geo = opts.geo ?? DEFAULT_GEO
  const armsBlend = Math.min(1, Math.max(0, opts.arms ?? 0))
  const side = opts.side ?? 'both'
  const base = SCENARIOS[scenarioId]
  // Urban skating is more upright than a speed tuck.
  const scn: Scenario = geo.kind === 'urban' ? { ...base, hipHeight: base.hipHeight + 0.05, trunk: base.trunk + 12 } : base
  const legFault = LEG_FAULTS.includes(scenarioId)
  const faulty = (s: 'L' | 'R') => !legFault || side === 'both' || side === s
  const trackR = faulty('R') ? scn.right : SCENARIOS.good.right
  const trackL = faulty('L') ? scn.left : SCENARIOS.good.left
  const tt = ((t % 1) + 1) % 1
  const pR = tt
  const pL = tt + 0.5
  const skR = skatePose(scn, trackR, 1, pR, geo)
  const skL = skatePose(scn, trackL, -1, pL, geo)

  const ankleOf = (sk: SkatePose): Vec3 => add(sk.contact, apply(sk.rot, [-BODY.ankleBack, geo.ankleHeight, 0]))
  const aR = ankleOf(skR)
  const aL = ankleOf(skL)

  // Pelvis rides over the gliding skate; lower during each push.
  // In a lean the hips sit well inside the skates.
  const sway = scn.signedZ ? -0.42 + 0.05 * Math.cos(2 * Math.PI * (tt - 0.2)) : 0.09 * Math.cos(2 * Math.PI * (tt - 0.25))
  const bob = -0.015 * Math.pow(Math.sin(2 * Math.PI * tt), 2)
  const yaw = 5 * DEG * Math.sin(2 * Math.PI * (tt - 0.1))
  let pelvisY = scn.hipHeight + bob
  const pelvisX = scn.hipBack
  const hipOff = (s: 1 | -1): Vec3 => [Math.sin(yaw) * s * BODY.hipHalfWidth, 0, Math.cos(yaw) * s * BODY.hipHalfWidth]

  // Lower the pelvis if either skate would be out of reach (a recovering foot can swing far out).
  const reach = (BODY.thigh + BODY.shank) * 0.985
  for (const [a, s] of [
    [aR, 1],
    [aL, -1],
  ] as const) {
    const h = add([pelvisX, 0, sway], hipOff(s))
    const dx = a[0] - h[0]
    const dz = a[2] - h[2]
    const maxY = a[1] + Math.sqrt(Math.max(0, reach * reach - dx * dx - dz * dz))
    pelvisY = Math.min(pelvisY, maxY)
  }
  const pelvis: Vec3 = [pelvisX, pelvisY, sway]

  const lean = scn.lean * DEG
  const leg = (side: 'L' | 'R', sk: SkatePose, ankle: Vec3, p: number, otherOnGround: boolean): LegPose => {
    const s = side === 'R' ? 1 : -1
    const hip = add(pelvis, hipOff(s))
    // Knee points along the skate, rotated inward when knees fall in.
    const kneeIn = faulty(side) ? scn.kneeIn : 0
    const poleYaw = (-s * sk.yawDeg + s * kneeIn) * DEG
    const pole: Vec3 = [Math.cos(poleYaw), 0.25, -Math.sin(poleYaw) - s * 0.05]
    const knee = solveKnee(hip, ankle, BODY.thigh, BODY.shank, pole)
    const shank = norm(sub(knee, ankle))
    const local = applyT(sk.rot, shank)
    const { phase, push } = legPhase(scn, p)
    const weight = sk.onGround ? (otherOnGround ? 0.5 : 1) : 0
    const axis = norm(sub(ankle, hip))
    const off = sub(sub(knee, hip), scale(axis, dot(sub(knee, hip), axis)))
    const valgus = Math.atan2(-s * off[2], len(sub(ankle, hip)) / 2) / DEG
    return {
      side,
      phase,
      push,
      skate: sk,
      hip,
      knee,
      ankle,
      kneeAngle: angleAt(hip, knee, ankle),
      edge: sk.rollDeg,
      collapse: Math.atan2(s * local[2], local[1]) / DEG,
      shinLean: Math.atan2(shank[0], shank[1]) / DEG,
      valgus,
      weight,
    }
  }
  const R = leg('R', skR, aR, pR, skL.onGround)
  const L = leg('L', skL, aL, pL, skR.onGround)

  // Upper body
  const trunk = (scn.trunk + 2 * Math.sin(4 * Math.PI * tt)) * DEG
  const dirFlat: Vec3 = [Math.cos(trunk) * Math.cos(yaw), Math.sin(trunk), -Math.cos(trunk) * Math.sin(yaw)]
  const dir: Vec3 = scn.lean ? norm([dirFlat[0], dirFlat[1] * Math.cos(lean), dirFlat[2] - dirFlat[1] * Math.sin(lean)]) : dirFlat
  const chest = add(pelvis, scale(dir, BODY.torso))
  const up: Vec3 = scn.lean ? [0, Math.cos(lean), -Math.sin(lean)] : [0, 1, 0]
  const head = add(chest, add(scale(dir, 0.13), scale(up, 0.08)))
  const side3: Vec3 = [Math.sin(yaw), 0, Math.cos(yaw)]
  const shoulders: [Vec3, Vec3] = [add(chest, scale(side3, -BODY.shoulderHalfWidth)), add(chest, scale(side3, BODY.shoulderHalfWidth))]

  const elbows: [Vec3, Vec3] = [shoulders[0], shoulders[1]]
  const hands: [Vec3, Vec3] = [shoulders[0], shoulders[1]]
  for (const i of [0, 1] as const) {
    const s = i === 0 ? -1 : 1
    // Hands resting on the lower back.
    const backHand = add(add(pelvis, scale(dir, 0.16)), add(scale(up, 0.12), scale(side3, s * 0.04)))
    const backPole = add(scale(side3, s), scale(up, 0.6))
    // Contralateral swing: the right arm comes forward while the left leg pushes.
    const phase = s === 1 ? tt - 0.1 : tt - 0.6
    const swing = (-10 + 55 * Math.cos(2 * Math.PI * phase)) * DEG
    const across = Math.max(0, Math.sin(swing)) * 0.35
    const upper = norm([Math.sin(swing), -Math.cos(swing), s * 0.12 - s * across])
    const swingElbow = add(shoulders[i], scale(upper, BODY.upperArm))
    const bend = (25 + 20 * Math.max(0, Math.sin(swing))) * DEG
    const fore = norm([Math.sin(swing + bend), -Math.cos(swing + bend), s * 0.05 - s * across])
    const swingHand = add(swingElbow, scale(fore, BODY.forearm))
    if (armsBlend <= 0) {
      elbows[i] = swingElbow
      hands[i] = swingHand
    } else {
      // Blend the hand target, then re-solve the elbow so the arm keeps its length.
      const e = armsBlend * armsBlend * (3 - 2 * armsBlend)
      const hand = add(scale(swingHand, 1 - e), scale(backHand, e))
      const mid = scale(add(shoulders[i], swingHand), 0.5)
      const swingPole = norm(sub(swingElbow, mid))
      const pole = add(scale(swingPole, 1 - e), scale(norm(backPole), e))
      elbows[i] = solveKnee(shoulders[i], hand, BODY.upperArm, BODY.forearm, pole)
      hands[i] = hand
    }
  }

  return { t: tt, pelvis, chest, head, shoulders, elbows, hands, legs: { L, R }, trunkDeg: scn.trunk, leanDeg: scn.lean }
}
