import * as THREE from 'three'
import type { SkateKind } from '../domain/equipment'
import { lastOutline } from '../domain/geometry'

/**
 * The boot's outer surface as a function, shared by the mesh and the marking spots.
 *
 * Coordinates: u is the fraction of boot length from the heel, side is +1 lateral / −1 medial,
 * and φ runs up one half of a cross-section, from the sole edge (0) to the centre line (1).
 * Heights are metres above the insole; widths are fractions of the boot width.
 *
 * Each cross-section is a rounded arch: the wall rises nearly vertical from the sole, then
 * curls in over the top. In front of the ankle the two halves meet over the instep and toes.
 * Around the ankle the walls stop at the collar line (φ = PHI_COLLAR) and the surface turns
 * down inside the boot instead, so the opening has a padded edge and a dark lining.
 */

export const SOLE = 0.007
/** Cross-section parameter of the collar line around the ankle opening. */
export const PHI_COLLAR = 0.62
/** Tongue thickness and half-width, metres. */
export const TONGUE_T = 0.007
export const TONGUE_HW = 0.017

type Table = [number, number][]

/** Monotone cubic interpolation (Fritsch–Carlson): smooth through every row, never overshooting. */
function curve(t: Table): (u: number) => number {
  const n = t.length
  const d = t.slice(0, -1).map(([u0, v0], i) => (t[i + 1][1] - v0) / (t[i + 1][0] - u0))
  const m = t.map((_, i) => (i === 0 ? d[0] : i === n - 1 ? d[n - 2] : d[i - 1] * d[i] <= 0 ? 0 : (d[i - 1] + d[i]) / 2))
  for (let i = 0; i < n - 1; i++) {
    if (d[i] === 0) {
      m[i] = m[i + 1] = 0
      continue
    }
    const a = m[i] / d[i]
    const b = m[i + 1] / d[i]
    const h = a * a + b * b
    if (h > 9) {
      const k = 3 / Math.sqrt(h)
      m[i] = k * a * d[i]
      m[i + 1] = k * b * d[i]
    }
  }
  return (u) => {
    if (n === 1 || u <= t[0][0]) return t[0][1]
    if (u >= t[n - 1][0]) return t[n - 1][1]
    let i = 0
    while (u > t[i + 1][0]) i++
    const h = t[i + 1][0] - t[i][0]
    const s = (u - t[i][0]) / h
    const s2 = s * s
    const s3 = s2 * s
    return (2 * s3 - 3 * s2 + 1) * t[i][1] + (s3 - 2 * s2 + s) * h * m[i] + (-2 * s3 + 3 * s2) * t[i + 1][1] + (s3 - s2) * h * m[i + 1]
  }
}

/** Plan outline split into lateral and medial edges, both with u ascending. */
const PLAN = (() => {
  const curve = new THREE.CatmullRomCurve3(
    lastOutline(1, 1).map(([u, v]) => new THREE.Vector3(u, 0, v)),
    true,
    'centripetal',
  )
  const pts = curve.getSpacedPoints(480)
  pts.pop()
  let toe = 0
  pts.forEach((p, i) => {
    if (p.x > pts[toe].x) toe = i
  })
  const edge = (from: number, to: number, step: number) => {
    const u: number[] = []
    const v: number[] = []
    for (let i = from; i !== to + step; i += step) {
      const p = pts[(i + pts.length) % pts.length]
      // Keep u strictly ascending so the edge is a function of u.
      if (u.length && p.x <= u[u.length - 1]) continue
      u.push(p.x)
      v.push(p.z)
    }
    return { u, v }
  }
  return { lat: edge(0, toe, 1), med: edge(pts.length, toe, -1), tip: pts[toe].x, tipV: pts[toe].z }
})()

/** Length of the boot outline, as a fraction of the nominal boot length (the toe tip). */
export const U_TIP = PLAN.tip

function edgeAt(e: { u: number[]; v: number[] }, u: number): number {
  const { u: us, v: vs } = e
  if (u <= us[0]) return 0
  if (u >= us[us.length - 1]) return PLAN.tipV
  let lo = 0
  let hi = us.length - 1
  while (hi - lo > 1) {
    const mid = (lo + hi) >> 1
    if (us[mid] <= u) lo = mid
    else hi = mid
  }
  const k = (u - us[lo]) / (us[hi] - us[lo])
  return vs[lo] + (vs[hi] - vs[lo]) * k
}

interface Profile {
  /** Height of the arch's centre line. Behind the ankle opening it is notional: the walls stop at the collar. */
  crown: Table
  /** How far the walls curl in toward the centre line (1 closes the arch). */
  lean: Table
  /** How far the lining drops inside the ankle opening. */
  dip: Table
  /** Height of the lower shell (carbon wrap and heel counter); capped at the collar. */
  wrap: Table
  /** Tongue centre line behind the instep: [u, height]. */
  tongue: Table
  /** Where the arch closes over the instep. */
  open: number
}

const SPEED: Profile = {
  // Behind the opening these set the collar line: highest at the Achilles, lower over the ankle bones.
  crown: [
    [0, 0.1417],
    [0.05, 0.137],
    [0.12, 0.1225],
    [0.2, 0.1175],
    [0.27, 0.1125],
    [0.32, 0.1035],
    [0.38, 0.08],
    [0.43, 0.071],
    [0.5, 0.062],
    [0.6, 0.052],
    [0.7, 0.045],
    [0.8, 0.039],
    [0.86, 0.035],
    [0.9, 0.032],
  ],
  lean: [
    [0, 0.72],
    [0.12, 0.8],
    [0.25, 0.8],
    [0.32, 0.88],
    [0.38, 1],
  ],
  dip: [
    [0, 0.088],
    [0.2, 0.076],
    [0.28, 0.056],
    [0.33, 0.028],
    [0.38, 0],
  ],
  wrap: [
    [0, 1],
    [0.1, 1],
    [0.2, 0.084],
    [0.3, 0.044],
    [0.42, 0.02],
    [0.5, 0.016],
    [0.9, 0.016],
    [0.97, 0.024],
  ],
  tongue: [
    [0.28, 0.113],
    [0.31, 0.103],
    [0.35, 0.09],
  ],
  open: 0.38,
}

/** Urban shells: a tall moulded cuff around the ankle and a fuller toe box. */
const URBAN: Profile = {
  crown: [
    [0, 0.217],
    [0.12, 0.217],
    [0.26, 0.209],
    [0.31, 0.186],
    [0.36, 0.14],
    [0.4, 0.1],
    [0.45, 0.085],
    [0.5, 0.075],
    [0.6, 0.065],
    [0.7, 0.058],
    [0.82, 0.05],
    [0.9, 0.045],
  ],
  lean: [
    [0, 0.3],
    [0.3, 0.36],
    [0.36, 0.7],
    [0.42, 1],
  ],
  dip: [
    [0, 0.14],
    [0.26, 0.13],
    [0.33, 0.08],
    [0.38, 0.03],
    [0.42, 0],
  ],
  // Urban shells are one plastic colour, so this only splits the wall's tessellation evenly.
  wrap: [[0, 0.06]],
  tongue: [
    [0.29, 0.19],
    [0.32, 0.17],
    [0.37, 0.13],
  ],
  open: 0.42,
}

/** Boot length the shape is drawn at, metres (the heel shaping below is in metres). */
export const BOOT_L = 0.265

const CURL = 1.15
const a = (phi: number) => (1 - Math.cos((phi * Math.PI) / 2)) ** CURL
const b = (phi: number) => Math.sin((phi * Math.PI) / 2)
const A_COLLAR = a(PHI_COLLAR)
const B_COLLAR = b(PHI_COLLAR)
/** Inverse of a(): the φ at which the arch has curled in by fraction `k`. */
const aInv = (k: number) => (2 / Math.PI) * Math.acos(1 - Math.min(1, Math.max(0, k)) ** (1 / CURL))

/**
 * Heel cup seen from the side: the shell bulges back around the heel bone, tucks in at the
 * Achilles and flares a little at the collar. Metres along x, fading out toward the midfoot.
 */
const HEEL: Table = [
  [-SOLE, 0.0035],
  [0.003, -0.0012],
  [0.015, -0.0038],
  [0.03, -0.0048],
  [0.058, -0.001],
  [0.085, 0.0042],
  [0.105, 0.003],
  [0.13, 0.0005],
]
const heelT = curve(HEEL)

/**
 * The shell curls under at the sole like a bathtub rather than meeting it at a sharp corner,
 * most around the heel. Fraction of the half-width the sole edge is tucked in by.
 */
const TUCK = curve([
  [0, 0.17],
  [0.25, 0.12],
  [0.5, 0.075],
  [0.9, 0.075],
  [1, 0.1],
])
const PHI_TUCK = 0.2
const tuck = (u: number, phi: number) => (phi >= PHI_TUCK ? 1 : 1 - TUCK(u) * (1 - Math.sin(((phi / PHI_TUCK) * Math.PI) / 2)))
const heelShift = (u: number, y: number) => {
  if (u >= 0.24) return 0
  const k = 1 - u / 0.24
  return heelT(y) * k * k * (3 - 2 * k)
}

export interface BootShape {
  kind: SkateKind
  /** Centre line and half-width of the plan outline at u (fractions of width). */
  centre(u: number): number
  halfWidth(u: number): number
  crown(u: number): number
  /** Height of the collar line (top of the shell walls) at u. */
  collar(u: number): number
  wrap(u: number): number
  open: number
  /** Surface point: x as a length fraction (u plus the heel shaping), y in metres above the insole, z as a width fraction (+ lateral). */
  point(u: number, side: number, phi: number, out?: THREE.Vector3): THREE.Vector3
  /** φ on the outer wall at height h (capped at the collar). */
  wallPhi(u: number, h: number): number
  /** φ on the closed arch where the surface is `dz` metres from the centre line. */
  archPhiAt(u: number, dz: number, width: number): number
  /** Outward normal of the cross-section at (u, side, φ), ignoring the slope along the boot. */
  normal(u: number, side: number, phi: number, width: number, out?: THREE.Vector3): THREE.Vector3
  /** Tongue centre line: height at u, from the toe-box end back to its top. */
  tongue(u: number): number
  tongueTop: number
}

const cache = new Map<SkateKind, BootShape>()

export function bootShape(kind: SkateKind): BootShape {
  const hit = cache.get(kind)
  if (hit) return hit
  const P = kind === 'urban' ? URBAN : SPEED
  const lastCrown = P.crown[P.crown.length - 1]
  const crownT = curve(P.crown)
  const leanT = curve(P.lean)
  const dipT = curve(P.dip)
  const wrapT = curve(P.wrap)

  const centre = (u: number) => (edgeAt(PLAN.lat, u) + edgeAt(PLAN.med, u)) / 2
  const halfWidth = (u: number) => Math.max(0, (edgeAt(PLAN.lat, u) - edgeAt(PLAN.med, u)) / 2)
  const crown = (u: number) => {
    if (u <= lastCrown[0]) return crownT(u)
    // The toe box rounds down to the sole edge in a quarter ellipse.
    const q = Math.min(1, (u - lastCrown[0]) / (PLAN.tip - lastCrown[0]))
    return -SOLE + (lastCrown[1] + SOLE) * Math.sqrt(Math.max(0, 1 - q * q))
  }
  const lean = leanT
  const dip = dipT
  const collar = (u: number) => -SOLE + (crown(u) + SOLE) * B_COLLAR
  const wrap = (u: number) => Math.min(wrapT(u), collar(u) - 0.0005)

  const point = (u: number, side: number, phi: number, out = new THREE.Vector3()) => {
    const c = centre(u)
    const h = halfWidth(u)
    const L = lean(u)
    const H = crown(u) + SOLE
    let z: number
    let y = -SOLE + H * b(phi)
    if (phi <= PHI_COLLAR) {
      z = c + side * h * (1 - L * a(phi)) * tuck(u, phi)
    } else {
      // Past the collar line the surface heads for the centre line; inside the opening it also drops.
      const zc = c + side * h * (1 - L * A_COLLAR)
      z = zc + (c - zc) * ((a(phi) - A_COLLAR) / (1 - A_COLLAR))
      const s = (phi - PHI_COLLAR) / (1 - PHI_COLLAR)
      y -= dip(u) * (1 - (1 - s) ** 3)
    }
    return out.set(u + heelShift(u, y) / BOOT_L, y, z)
  }

  // Tongue: on the instep it rides the arch; behind the opening it stands up in front of the shin.
  const tongueRise = curve([...P.tongue, [P.open, crown(P.open) + TONGUE_T * 0.5]])
  const tongue = (u: number) => (u >= P.open ? crown(u) + TONGUE_T * 0.5 : tongueRise(u))

  const shape: BootShape = {
    kind,
    centre,
    halfWidth,
    crown,
    collar,
    wrap,
    open: P.open,
    point,
    wallPhi: (u, hgt) => {
      const H = crown(u) + SOLE
      const k = Math.min(B_COLLAR, Math.max(0, (hgt + SOLE) / H))
      return (2 / Math.PI) * Math.asin(k)
    },
    archPhiAt: (u, dz, width) => {
      const h = halfWidth(u) * width
      return h <= 0 ? 1 : aInv(1 - dz / h)
    },
    normal: (u, side, phi, width, out = new THREE.Vector3()) => {
      const e = 0.01
      const p0 = point(u, side, Math.max(0, phi - e))
      const p1 = point(u, side, Math.min(1, phi + e))
      const tz = (p1.z - p0.z) * width
      const ty = p1.y - p0.y
      // Rotate the tangent a quarter turn, picking the side that faces away from the centre line.
      let nz = ty
      let ny = -tz
      if (nz * side < 0 || (Math.abs(nz) < 1e-9 && ny < 0)) {
        nz = -nz
        ny = -ny
      }
      return out.set(0, ny, nz).normalize()
    },
    tongue,
    tongueTop: P.tongue[0][0],
  }
  cache.set(kind, shape)
  return shape
}
