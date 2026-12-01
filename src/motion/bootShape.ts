import * as THREE from 'three'
import type { BootId, SkateKind } from '../domain/equipment'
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
 *
 * On top of that come the details that make it read as a moulded race shell: a narrower heel,
 * a waist under the arch and a wider forefoot; a cupped heel; bumps over both ankle bones; an
 * outside collar a little lower than the inside; toe spring and a slight heel pitch.
 */

export const SOLE = 0.007
/** Cross-section parameter of the collar line around the ankle opening. */
export const PHI_COLLAR = 0.62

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

/** Boot size the shape is drawn at, metres (the heel and ankle shaping below are in metres). */
export const BOOT_L = 0.265
export const BOOT_W = 0.1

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
  /** Tongue thickness and half-width, metres. */
  tongueT: number
  tongueHW: number
  /** Where the arch closes over the instep. */
  open: number
  /** Toe spring and heel pitch, metres. */
  spring: number
  pitch: number
  /** How strongly the heel counter pinches in at the Achilles (0 for none). */
  pinch: number
}

const SPEED: Profile = {
  // Behind the opening these set the collar line: tallest at the Achilles, scooped over the
  // ankle bones. In front, the instep sweeps down in an S to a long, low toe.
  crown: [
    [0, 0.1466],
    [0.05, 0.1393],
    [0.12, 0.1212],
    [0.2, 0.1127],
    [0.27, 0.1091],
    [0.32, 0.103],
    [0.38, 0.079],
    [0.43, 0.07],
    [0.5, 0.06],
    [0.6, 0.049],
    [0.7, 0.041],
    [0.8, 0.035],
    [0.88, 0.029],
  ],
  lean: [
    [0, 0.9],
    [0.1, 0.9],
    [0.22, 0.88],
    [0.32, 0.92],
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
    [0.275, 0.11],
    [0.31, 0.1],
    [0.35, 0.087],
  ],
  tongueT: 0.007,
  tongueHW: 0.017,
  open: 0.38,
  spring: 0.006,
  pitch: 0.0028,
  pinch: 1,
}

/**
 * Urban lower shell: a hard shell that wraps the foot and ankle (the cuff, built separately, sits
 * over it), open over the instep in a throat where the liner's tongue and the laces show.
 */
const URBAN: Profile = {
  crown: [
    [0, 0.1224],
    [0.08, 0.12],
    [0.16, 0.1083],
    [0.25, 0.1069],
    [0.32, 0.0955],
    [0.38, 0.0806],
    [0.44, 0.0716],
    [0.52, 0.0668],
    [0.6, 0.0632],
    [0.7, 0.057],
    [0.82, 0.05],
    [0.9, 0.045],
  ],
  // Upright around the ankle, then curling well in, so the throat is a narrow opening.
  lean: [
    [0, 0.8],
    [0.12, 0.6],
    [0.25, 0.55],
    [0.34, 0.9],
    [0.42, 1.3],
    [0.6, 1.3],
    [0.7, 1.05],
    [0.8, 1],
  ],
  // The liner fills the shell: deep around the ankle, just below the edges in the throat.
  dip: [
    [0, 0.06],
    [0.25, 0.05],
    [0.34, 0.02],
    [0.42, 0.008],
    [0.6, 0.006],
    [0.62, 0],
  ],
  // One plastic colour throughout, so this only splits the wall's tessellation evenly.
  wrap: [[0, 0.035]],
  tongue: [
    [0.36, 0.088],
    [0.42, 0.079],
    [0.5, 0.072],
    [0.58, 0.067],
  ],
  tongueT: 0.01,
  tongueHW: 0.022,
  open: 0.62,
  spring: 0.003,
  pitch: 0,
  pinch: 0,
}

/**
 * Where each Bont model differs from the base race shell (the Eclipse), traced from the product
 * photos: how far the carbon heel counter reaches and, on the Semi Race III, the taller cuff.
 */
const MODELS: Partial<Record<BootId, Partial<Profile>>> = {
  // A big carbon counter whose edge sweeps diagonally from the midfoot up to the collar.
  'bont-slipstream': {
    wrap: [
      [0, 1],
      [0.12, 1],
      [0.2, 0.092],
      [0.3, 0.06],
      [0.4, 0.04],
      [0.5, 0.02],
      [0.58, 0.012],
      [0.9, 0.012],
      [0.97, 0.02],
    ],
  },
  // Forged carbon base, standing a little higher along the sides.
  'bont-vaypor-7': {
    wrap: [
      [0, 1],
      [0.14, 1],
      [0.22, 0.088],
      [0.32, 0.055],
      [0.44, 0.03],
      [0.55, 0.021],
      [0.9, 0.019],
      [0.97, 0.027],
    ],
  },
  // A distance boot: the cuff stands about an inch above the ankle bone, level all round rather
  // than scooped over the ankle bones; the tongue rises with it. Carbon shows only low on the heel,
  // and the plastic cuff smooths the back, so the Achilles pinch is shallow.
  'bont-semi-race-3': {
    pinch: 0.25,
    crown: [
      [0, 0.207],
      [0.06, 0.205],
      [0.14, 0.201],
      [0.22, 0.199],
      [0.28, 0.193],
      [0.32, 0.175],
      [0.35, 0.128],
      [0.38, 0.079],
      [0.43, 0.07],
      [0.5, 0.06],
      [0.6, 0.049],
      [0.7, 0.041],
      [0.8, 0.035],
      [0.88, 0.029],
    ],
    dip: [
      [0, 0.13],
      [0.2, 0.118],
      [0.28, 0.095],
      [0.33, 0.045],
      [0.38, 0],
    ],
    wrap: [
      [0, 0.05],
      [0.1, 0.05],
      [0.22, 0.044],
      [0.32, 0.03],
      [0.45, 0.015],
      [0.6, 0.009],
      [0.9, 0.009],
      [0.97, 0.013],
    ],
    tongue: [
      [0.27, 0.172],
      [0.3, 0.162],
      [0.33, 0.135],
      [0.36, 0.098],
    ],
  },
}

/** Cross-section curl: rounder around the heel, squarer shoulders over the forefoot. */
const CURL = curve([
  [0, 0.95],
  [0.15, 0.98],
  [0.4, 1.15],
  [1, 1.15],
])
const a = (phi: number, k: number) => (1 - Math.cos((phi * Math.PI) / 2)) ** k
const b = (phi: number) => Math.sin((phi * Math.PI) / 2)
const B_COLLAR = b(PHI_COLLAR)
/** Inverse of a(): the φ at which the arch has curled in by fraction `f`. */
const aInv = (f: number, k: number) => (2 / Math.PI) * Math.acos(1 - Math.min(1, Math.max(0, f)) ** (1 / k))

/**
 * Plan shape of the shell against the last: a narrower heel, a waist under the arch (more on
 * the inside, which gives the arch its curve) and a slightly wider forefoot.
 */
const LAT_W = curve([
  [0, 0.9],
  [0.16, 0.91],
  [0.3, 0.98],
  [0.4, 0.96],
  [0.55, 1.01],
  [0.68, 1.03],
  [0.85, 1.01],
  [0.95, 1],
])
const MED_W = curve([
  [0, 0.9],
  [0.16, 0.9],
  [0.28, 0.96],
  [0.4, 0.88],
  [0.52, 0.97],
  [0.66, 1.03],
  [0.78, 1.02],
  [0.92, 1],
])
const latEdge = (u: number) => edgeAt(PLAN.lat, u) * LAT_W(u)
const medEdge = (u: number) => edgeAt(PLAN.med, u) * MED_W(u)

/**
 * Heel cup seen from the side: the shell bulges back around the heel bone, tucks in at the
 * Achilles and flares back a little at the collar. Metres along x, fading out toward the midfoot.
 */
const HEEL = curve([
  [-SOLE, 0.004],
  [0.004, -0.0016],
  [0.018, -0.0055],
  [0.034, -0.0062],
  [0.056, -0.0015],
  [0.08, 0.0058],
  [0.098, 0.0045],
  [0.114, 0],
  [0.13, -0.0015],
])
const heelShift = (u: number, y: number) => {
  if (u >= 0.24) return 0
  const k = 1 - u / 0.24
  return HEEL(y) * k * k * (3 - 2 * k)
}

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

/**
 * Seen from behind, the heel counter pinches in at the Achilles between the heel bulge and the
 * collar: a fraction of the half-width, strongest at the back and fading out by the ankle.
 */
const pinch = (u: number, y: number) => {
  if (u >= 0.3) return 0
  const k = 1 - u / 0.3
  const dy = (y - 0.084) / 0.022
  return 0.16 * Math.exp(-dy * dy) * k * k * (3 - 2 * k)
}

/** The outside collar sits a little lower than the inside, as on real shells. Metres. */
const LAT_DROP = curve([
  [0, 0],
  [0.06, 0.003],
  [0.12, 0.006],
  [0.24, 0.006],
  [0.32, 0.002],
  [0.38, 0],
])

/** Urban shells widen around the ankle so the cuff can close over them with a small gap. */
const urbanAnkle = (u: number, y: number) => {
  const du = (u - 0.19) / 0.1
  const dy = (y - 0.065) / 0.035
  return 0.014 * Math.exp(-(du * du + dy * dy))
}

/** Moulded bumps over the ankle bones: the inner one higher and further forward. */
const ANKLE_BUMP = 0.005
const ankle = (u: number, y: number, side: number) => {
  const [cu, cy] = side > 0 ? [0.15, 0.062] : [0.19, 0.074]
  const du = (u - cu) / 0.055
  const dy = (y - cy) / 0.017
  return ANKLE_BUMP * Math.exp(-(du * du + dy * dy))
}

/** Shapes of the toe spring (the toe lifts off the frame line) and of the heel pitch, 0–1. */
const springShape = (u: number) => Math.min(1, Math.max(0, (u - 0.7) / (U_TIP - 0.7))) ** 1.6
const pitchShape = (u: number) => Math.max(0, 1 - u / 0.5) ** 2

export interface BootShape {
  kind: SkateKind
  boot: BootId
  /** Centre line and half-width of the plan outline at u (fractions of width). */
  centre(u: number): number
  halfWidth(u: number): number
  crown(u: number): number
  /** Height of the collar line (top of the shell walls) at u, on the inside. */
  collar(u: number): number
  wrap(u: number): number
  /** φ of the line between the lower shell and the upper. */
  wrapPhi(u: number): number
  /** How far the sole is lifted at u: toe spring plus heel pitch. */
  lift(u: number): number
  /** Toe spring alone (the underside of the sole follows only this). */
  spring(u: number): number
  open: number
  /** Surface point: x as a length fraction (u plus the heel shaping), y in metres above the insole, z as a width fraction (+ lateral). */
  point(u: number, side: number, phi: number, out?: THREE.Vector3): THREE.Vector3
  /** φ on the outer wall at height h (capped at the collar). */
  wallPhi(u: number, side: number, h: number): number
  /** φ on the closed arch where the surface is `dz` metres from the centre line. */
  archPhiAt(u: number, dz: number, width: number): number
  /** Outward normal of the cross-section at (u, side, φ), ignoring the slope along the boot. */
  normal(u: number, side: number, phi: number, width: number, out?: THREE.Vector3): THREE.Vector3
  /** Tongue centre line: height at u, from the toe-box end back to its top. */
  tongue(u: number): number
  tongueTop: number
  tongueT: number
  tongueHW: number
}

const cache = new Map<BootId, BootShape>()

export function bootShape(boot: BootId): BootShape {
  const hit = cache.get(boot)
  if (hit) return hit
  const kind: SkateKind = boot === 'urban' ? 'urban' : 'speed'
  const P: Profile = kind === 'urban' ? URBAN : { ...SPEED, ...MODELS[boot] }
  const lastCrown = P.crown[P.crown.length - 1]
  const crownT = curve(P.crown)
  const lean = curve(P.lean)
  const dip = curve(P.dip)
  const wrapT = curve(P.wrap)
  const speed = kind === 'speed'

  const centre = (u: number) => (latEdge(u) + medEdge(u)) / 2
  const halfWidth = (u: number) => Math.max(0, (latEdge(u) - medEdge(u)) / 2)
  const crown = (u: number) => {
    if (u <= lastCrown[0]) return crownT(u)
    // The toe rounds down to the sole: a long, low nose, pointed but not sharp.
    const q = Math.min(1, (u - lastCrown[0]) / (PLAN.tip - lastCrown[0]))
    return -SOLE + (lastCrown[1] + SOLE) * Math.max(0, 1 - q ** 1.8) ** 0.6
  }
  const collar = (u: number) => -SOLE + (crown(u) + SOLE) * B_COLLAR
  const wrap = (u: number) => Math.min(wrapT(u), collar(u) - 0.0005)
  const spring = (u: number) => P.spring * springShape(u)
  const lift = (u: number) => spring(u) + P.pitch * pitchShape(u)
  /** Sideways shaping on top of the arch, metres: ankle bumps (speed) or the ankle wrap (urban). */
  const bulge = (u: number, y: number, side: number) => (speed ? ankle(u, y, side) : urbanAnkle(u, y)) / BOOT_W
  const pinchAt = (u: number, y: number) => (P.pinch ? P.pinch * pinch(u, y) : 0)
  /** Arch height on one side: the outside collar is a little lower on speed shells. */
  const archH = (u: number, side: number) => crown(u) + SOLE - (speed && side > 0 ? LAT_DROP(u) / B_COLLAR : 0)

  const point = (u: number, side: number, phi: number, out = new THREE.Vector3()) => {
    const c = centre(u)
    const h = halfWidth(u)
    const L = lean(u)
    const k = CURL(u)
    const H = archH(u, side)
    let y = -SOLE + H * b(phi)
    let z: number
    if (phi <= PHI_COLLAR) {
      z = c + side * (h * (1 - L * a(phi, k)) * tuck(u, phi) * (1 - pinchAt(u, y)) + bulge(u, y, side))
    } else {
      // Past the collar line the surface heads for the centre line; inside the opening it also drops.
      const aw = a(PHI_COLLAR, k)
      const yc = -SOLE + H * B_COLLAR
      const zc = c + side * (h * (1 - L * aw) * (1 - pinchAt(u, yc)) + bulge(u, yc, side))
      z = zc + (c - zc) * ((a(phi, k) - aw) / (1 - aw))
      const s = (phi - PHI_COLLAR) / (1 - PHI_COLLAR)
      y -= dip(u) * (1 - (1 - s) ** 3)
    }
    return out.set(u + heelShift(u, y) / BOOT_L, y + lift(u), z)
  }

  // Tongue: on the instep it rides the arch; behind the opening it stands up in front of the shin.
  const tongueRise = curve([...P.tongue, [P.open, crown(P.open) + P.tongueT * 0.5]])
  const tongue = (u: number) => (u >= P.open ? crown(u) + P.tongueT * 0.5 : tongueRise(u)) + lift(u)

  const shape: BootShape = {
    kind,
    boot,
    centre,
    halfWidth,
    crown,
    collar,
    wrap,
    wrapPhi: (u) => {
      const H = crown(u) + SOLE
      return H > 0 ? Math.min(PHI_COLLAR, (2 / Math.PI) * Math.asin(Math.min(1, (wrap(u) + SOLE) / H))) : 0
    },
    lift,
    spring,
    open: P.open,
    point,
    wallPhi: (u, side, hgt) => {
      const H = archH(u, side)
      const k = Math.min(B_COLLAR, Math.max(0, (hgt - lift(u) + SOLE) / H))
      return (2 / Math.PI) * Math.asin(k)
    },
    archPhiAt: (u, dz, width) => {
      const h = halfWidth(u) * width
      return h <= 0 ? 1 : aInv(1 - dz / h, CURL(u))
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
    tongueT: P.tongueT,
    tongueHW: P.tongueHW,
  }
  cache.set(boot, shape)
  return shape
}
