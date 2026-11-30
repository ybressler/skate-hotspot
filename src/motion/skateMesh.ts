import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { frameOutline } from '../domain/frameShape'
import { lastOutline, offsetOutline } from '../domain/geometry'
import type { ZoneId } from '../domain/types'
import { BOOT_L, bootShape, PHI_COLLAR, SOLE, TONGUE_HW, TONGUE_T, U_TIP, type BootShape } from './bootShape'
import { DEFAULT_GEO, type Geo } from './kinematics'

/**
 * One skate as a three.js group, shared by the motion lab and the 3D marking view.
 * Local frame: origin at the wheel contact centre, x forward, y up, z to the skater's right.
 */

export const FOOT_L = BOOT_L
export const FOOT_W = 0.1
/** Fraction of boot length that sits above the frame centre. */
export const BOOT_CENTRE = 0.455

const X = (u: number) => (u - BOOT_CENTRE) * FOOT_L

/** Where each spot sits on the boot. Heights are metres above the insole; side +1 is lateral. */
type Placement =
  | { at: 'wall'; u: number; side: 1 | -1; h: number }
  | { at: 'crown'; u: number; lift: number }
  | { at: 'tongue'; u: number }
  | { at: 'collar'; u: number; side: 1 | -1 }
  | { at: 'back'; h: number }
  | { at: 'tip'; h: number }
  /** Under the foot: [u, h, v as a fraction of width]. */
  | { at: 'inside'; u: number; h: number; v: number }

const ZONE3D: Record<ZoneId, Placement> = {
  'toe-tips': { at: 'tip', h: 0.014 },
  'toe-tops': { at: 'crown', u: 0.88, lift: 0.003 },
  met1: { at: 'wall', u: 0.73, side: -1, h: 0.02 },
  met5: { at: 'wall', u: 0.64, side: 1, h: 0.018 },
  ball: { at: 'inside', u: 0.7, h: -0.004, v: -0.05 },
  'met5-base': { at: 'wall', u: 0.45, side: 1, h: 0.018 },
  navicular: { at: 'wall', u: 0.37, side: -1, h: 0.036 },
  arch: { at: 'inside', u: 0.45, h: 0.004, v: -0.25 },
  instep: { at: 'crown', u: 0.45, lift: 0.012 },
  'med-malleolus': { at: 'wall', u: 0.19, side: -1, h: 0.074 },
  'lat-malleolus': { at: 'wall', u: 0.15, side: 1, h: 0.062 },
  'heel-back': { at: 'back', h: 0.045 },
  'heel-sides': { at: 'wall', u: 0.08, side: -1, h: 0.028 },
  'heel-bottom': { at: 'inside', u: 0.12, h: -0.004, v: 0 },
  achilles: { at: 'back', h: 0.1 },
  'cuff-front': { at: 'tongue', u: 0.31 },
  'cuff-inner': { at: 'collar', u: 0.13, side: -1 },
  'cuff-outer': { at: 'collar', u: 0.13, side: 1 },
}

/** Spots float this far off the surface, so markers and glows sit on the boot rather than in it. */
const LIFT = 0.0025

export function zoneLocal(zone: ZoneId, s: 1 | -1, geo: Geo = DEFAULT_GEO): THREE.Vector3 {
  const shape = bootShape(geo.kind)
  const z = ZONE3D[zone]
  const out = new THREE.Vector3()
  switch (z.at) {
    case 'wall': {
      const phi = shape.wallPhi(z.u, z.h)
      const p = shape.point(z.u, z.side, phi)
      const n = shape.normal(z.u, z.side, phi, FOOT_W)
      out.set(X(p.x), p.y + n.y * LIFT, p.z * FOOT_W + n.z * LIFT)
      break
    }
    case 'crown':
      out.set(X(z.u), shape.crown(z.u) + z.lift, shape.centre(z.u) * FOOT_W)
      break
    case 'tongue':
      out.set(X(z.u) + TONGUE_T * 0.5 + LIFT + 0.002, shape.tongue(z.u) + 0.002, shape.centre(z.u) * FOOT_W)
      break
    case 'collar': {
      const p = shape.point(z.u, z.side, PHI_COLLAR)
      out.set(X(p.x), p.y + 0.008, p.z * FOOT_W + z.side * 0.005)
      break
    }
    case 'back': {
      const p = shape.point(0, 1, shape.wallPhi(0, z.h))
      out.set(X(p.x) - LIFT - 0.001, z.h, 0)
      break
    }
    case 'tip': {
      // The toe box rounds down to the sole: find where it passes height h.
      let lo = 0.9
      let hi = U_TIP
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2
        if (shape.crown(mid) > z.h) lo = mid
        else hi = mid
      }
      out.set(X(lo) + LIFT + 0.001, z.h, shape.centre(lo) * FOOT_W)
      break
    }
    case 'inside':
      out.set(X(z.u), z.h, z.v * FOOT_W)
      break
  }
  out.y += geo.insoleY
  out.z *= s
  return out
}

export interface SkateMaterials {
  /** Lower shell and heel counter: carbon twill under clearcoat. Also the aero helmet. */
  carbon: THREE.MeshPhysicalMaterial
  /** Glossy synthetic upper over the toes and sides. */
  upper: THREE.MeshPhysicalMaterial
  /** Padded collar, tongue, strap and lining. */
  fabric: THREE.MeshStandardMaterial
  lace: THREE.MeshStandardMaterial
  /** Urban shells and the sole plate. */
  plastic: THREE.MeshStandardMaterial
  frame: THREE.MeshStandardMaterial
  bolt: THREE.MeshStandardMaterial
  wheel: THREE.MeshPhysicalMaterial
  hub: THREE.MeshStandardMaterial
}

export interface SkateColors {
  carbon: string
  frame: string
  wheel: string
  hub: string
  upper?: string
  fabric?: string
}

const UPPER = '#e9ecf0'
const FABRIC = '#15181c'

export function makeSkateMaterials(c: SkateColors): { mats: SkateMaterials; dispose: () => void } {
  const twill = makeTwillTexture()
  twill.wrapS = twill.wrapT = THREE.RepeatWrapping
  twill.repeat.set(140, 140)
  const upper = c.upper ?? UPPER
  const mats: SkateMaterials = {
    carbon: new THREE.MeshPhysicalMaterial({ color: c.carbon, roughness: 0.42, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.12, map: twill }),
    // A pearl finish: the thin-film sheen shifts slightly with the viewing angle, like a coated race boot.
    upper: new THREE.MeshPhysicalMaterial({
      color: upper,
      roughness: 0.3,
      metalness: 0.2,
      clearcoat: 1,
      clearcoatRoughness: 0.06,
      iridescence: 0.6,
      iridescenceIOR: 1.45,
      iridescenceThicknessMinimum: 220,
      iridescenceThicknessMaximum: 680,
    }),
    fabric: new THREE.MeshStandardMaterial({ color: c.fabric ?? FABRIC, roughness: 0.92, metalness: 0 }),
    lace: new THREE.MeshStandardMaterial({ color: upper, roughness: 0.7, metalness: 0 }),
    plastic: new THREE.MeshStandardMaterial({ color: c.carbon, roughness: 0.5, metalness: 0 }),
    // Satin anodised aluminium.
    frame: new THREE.MeshStandardMaterial({ color: c.frame, roughness: 0.3, metalness: 0.9 }),
    bolt: new THREE.MeshStandardMaterial({ color: '#c9d0d8', roughness: 0.22, metalness: 1 }),
    wheel: new THREE.MeshPhysicalMaterial({ color: c.wheel, roughness: 0.48, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.35 }),
    hub: new THREE.MeshStandardMaterial({ color: c.hub, roughness: 0.35, metalness: 0.6 }),
  }
  return {
    mats,
    dispose: () => {
      twill.dispose()
      Object.values(mats).forEach((m) => m.dispose())
    },
  }
}

export function setSkateColors(mats: SkateMaterials, c: SkateColors) {
  mats.carbon.color.set(c.carbon)
  mats.plastic.color.set(c.carbon)
  mats.frame.color.set(c.frame)
  mats.wheel.color.set(c.wheel)
  mats.hub.color.set(c.hub)
  mats.upper.color.set(c.upper ?? UPPER)
  mats.lace.color.set(c.upper ?? UPPER)
  mats.fabric.color.set(c.fabric ?? FABRIC)
}

export interface SkateMesh {
  group: THREE.Group
  /** The spokes of each wheel, centred on its axle: set rotation.z to turn the wheels. */
  spokes: THREE.Mesh[]
}

/** Copies of `g` moved to each position, merged into one geometry (one draw call). */
function mergeAt(g: THREE.BufferGeometry, at: [number, number, number][]): THREE.BufferGeometry {
  return mergeGeometries(at.map(([x, y, z]) => g.clone().translate(x, y, z)))
}

/** `g` turned so its local +z (or +y) points along `dir`, then moved to `at`. */
function placed(g: THREE.BufferGeometry, at: THREE.Vector3, dir: THREE.Vector3, from = new THREE.Vector3(0, 0, 1)) {
  const q = new THREE.Quaternion().setFromUnitVectors(from, dir)
  return g.clone().applyQuaternion(q).translate(at.x, at.y, at.z)
}

/**
 * Builds boot, frame and wheels for one skate. Geometries are handed to `track` for disposal.
 * Parts that never move relative to each other share one mesh per material, so a skate costs
 * about a dozen draw calls. Tyres and hubs are round, so only spokes turn. `lite` halves the
 * tessellation for weak devices.
 */
export function buildSkate(
  geo: Geo,
  s: 1 | -1,
  mats: SkateMaterials,
  track: (...d: { dispose(): void }[]) => void,
  lite = false,
): SkateMesh {
  const urban = geo.kind === 'urban'
  const shape = bootShape(geo.kind)
  const iy = geo.insoleY
  const group = new THREE.Group()
  const fabricParts: THREE.BufferGeometry[] = []
  const metalParts: THREE.BufferGeometry[] = []
  const darkParts: THREE.BufferGeometry[] = []
  const laceParts: THREE.BufferGeometry[] = []
  /** Small parts in the frame's anodised colour. */
  const accentParts: THREE.BufferGeometry[] = []
  /** A point on the boot surface in skate coordinates. */
  const at = (u: number, side: number, phi: number) => {
    const p = shape.point(u, side, phi)
    return new THREE.Vector3(X(p.x), iy + p.y, s * p.z * FOOT_W)
  }
  const normalAt = (u: number, side: number, phi: number) => {
    const n = shape.normal(u, side, phi, FOOT_W)
    return new THREE.Vector3(0, n.y, s * n.z)
  }

  /* ---------- shell: lower shell, glossy upper and lining as one smooth surface ---------- */
  const shell = shellGeometry(shape, s, iy, lite)
  const boot = new THREE.Mesh(shell, [urban ? mats.plastic : mats.carbon, urban ? mats.plastic : mats.upper, mats.fabric])
  boot.name = 'shell'
  boot.castShadow = true
  group.add(boot)

  // Sole plate, a little proud of the shell so it reads as its own part.
  const soleOutline = offsetOutline(lastOutline(FOOT_L, FOOT_W), 0.0012)
  const solePts = new THREE.SplineCurve(soleOutline.map(([u, v]) => new THREE.Vector2(u - BOOT_CENTRE * FOOT_L, -s * v))).getPoints(lite ? 48 : 96)
  const soleTop = iy - SOLE + 0.002
  const soleG = new THREE.ExtrudeGeometry(new THREE.Shape(solePts), {
    depth: soleTop - geo.frameTop,
    curveSegments: 4,
    bevelEnabled: true,
    bevelThickness: 0.0008,
    bevelSize: 0.0008,
    bevelSegments: 1,
  })
  soleG.rotateX(-Math.PI / 2)
  soleG.translate(0, geo.frameTop, 0)
  group.add(new THREE.Mesh(soleG, mats.plastic))

  /* ---------- padded collar around the ankle opening ---------- */
  {
    const uEnd = shape.open - 0.04
    const n = lite ? 18 : 34
    const path: THREE.Vector3[] = []
    const r: number[] = []
    const rUp: number[] = []
    const rBack = urban ? 0.0105 : 0.0072
    for (let k = 0; k <= 2 * n; k++) {
      const side = k < n ? 1 : -1
      const t = k < n ? 1 - k / n : (k - n) / n
      const u = uEnd * t * t
      const p = at(u, side, PHI_COLLAR)
      // Thinner toward the front, where the collar tucks under the strap and tongue.
      const end = Math.min(1, (1 - t) * 6)
      const rad = (rBack + (0.006 - rBack) * t) * (0.55 + 0.45 * end)
      path.push(p)
      r.push(rad)
      rUp.push(rad * 1.35)
    }
    // Outward from the opening, horizontal: away from a point inside the ankle.
    const centre = new THREE.Vector3(X(uEnd * 0.5), 0, s * shape.centre(uEnd * 0.5) * FOOT_W)
    const outward = path.map((p, i) => {
      const t = new THREE.Vector3().subVectors(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)])
      const o = new THREE.Vector3(-t.z, 0, t.x).normalize()
      if (o.x * (p.x - centre.x) + o.z * (p.z - centre.z) < 0) o.negate()
      return o
    })
    // Padding sits on the shell edge, its outer face flush with the shell rather than overhanging it.
    const rolled = path.map((p, i) => p.clone().addScaledVector(outward[i], -r[i] * 0.35).add(new THREE.Vector3(0, rUp[i] * 0.5, 0)))
    fabricParts.push(sweep(rolled, outward, r, rUp, lite ? 8 : 12, 2))
  }

  /* ---------- tongue ---------- */
  const uToe = urban ? 0.76 : 0.75
  {
    const n = lite ? 14 : 28
    const path: THREE.Vector3[] = []
    const ups: THREE.Vector3[] = []
    const thick: number[] = []
    const half: number[] = []
    for (let k = 0; k <= n; k++) {
      // Denser near the top, where the tongue bends.
      const f = (k / n) ** 1.4
      const u = shape.tongueTop + (uToe - shape.tongueTop) * f
      path.push(new THREE.Vector3(X(u), iy + shape.tongue(u), s * shape.centre(u) * FOOT_W))
      const end = Math.min(1, k / 2, (n - k) / 2)
      thick.push(TONGUE_T * (0.5 + 0.35 * (1 - f)) * (0.6 + 0.4 * end))
      half.push(TONGUE_HW * (1 - 0.25 * f) * (0.75 + 0.25 * end))
    }
    for (let k = 0; k <= n; k++) {
      const t = new THREE.Vector3().subVectors(path[Math.min(n, k + 1)], path[Math.max(0, k - 1)])
      ups.push(new THREE.Vector3(-t.y, t.x, 0).normalize())
    }
    fabricParts.push(sweep(path, ups, thick, half, lite ? 10 : 16, 3.2))
  }

  /* ---------- eyelets and laces ---------- */
  {
    const pairs = 6
    const u0 = urban ? 0.47 : 0.44
    const u1 = urban ? 0.72 : 0.71
    const eyeG = new THREE.TorusGeometry(0.0027, 0.0009, lite ? 4 : 6, lite ? 8 : 12)
    const rows: THREE.Vector3[][] = []
    for (let i = 0; i < pairs; i++) {
      const u = u0 + ((u1 - u0) * i) / (pairs - 1)
      const phi = shape.archPhiAt(u, TONGUE_HW + 0.0045, FOOT_W)
      const pair = [-1, 1].map((side) => {
        const p = at(u, side, phi)
        const nrm = normalAt(u, side, phi)
        metalParts.push(placed(eyeG, p.clone().addScaledVector(nrm, 0.0004), nrm))
        return p.addScaledVector(nrm, 0.0012)
      })
      rows.push(pair)
    }
    eyeG.dispose()
    const lace = (a: THREE.Vector3, b: THREE.Vector3, u: number) => {
      // Arch over the tongue: the lace's midpoint clears the tongue's top surface.
      const top = iy + shape.tongue(u) + TONGUE_T * 0.5 + 0.0014
      const mid = a.clone().add(b).multiplyScalar(0.5)
      const c = new THREE.Vector3(mid.x, 2 * top - (a.y + b.y) / 2, mid.z)
      laceParts.push(new THREE.TubeGeometry(new THREE.QuadraticBezierCurve3(a, c, b), lite ? 5 : 9, 0.0011, lite ? 4 : 5, false))
    }
    for (let i = 0; i < pairs - 1; i++) {
      const um = u0 + ((u1 - u0) * (i + 0.5)) / (pairs - 1)
      lace(rows[i][0], rows[i + 1][1], um)
      lace(rows[i][1], rows[i + 1][0], um)
    }
    lace(rows[pairs - 1][0], rows[pairs - 1][1], u1)
  }

  /* ---------- ankle strap and buckle ---------- */
  {
    const wall = (u: number, side: number, h: number) => {
      const phi = shape.wallPhi(u, h)
      return at(u, side, phi).addScaledVector(normalAt(u, side, phi), 0.0024)
    }
    const rim = (u: number, side: number) => at(u, side, PHI_COLLAR).add(new THREE.Vector3(0, urban ? 0.012 : 0.0105, s * side * 0.004))
    const front = (u: number) => {
      const e = 0.01
      const t = new THREE.Vector2(X(u + e) - X(u - e), shape.tongue(u + e) - shape.tongue(u - e))
      const n = new THREE.Vector2(-t.y, t.x).normalize()
      const d = TONGUE_T * 0.5 + 0.004
      return new THREE.Vector3(X(u) + n.x * d, iy + shape.tongue(u) + n.y * d, s * shape.centre(u) * FOOT_W)
    }
    const ctrl = urban
      ? [wall(0.17, -1, 0.14), rim(0.25, -1), front(0.315), rim(0.24, 1), wall(0.14, 1, 0.142)]
      : [wall(0.22, -1, 0.07), rim(0.275, -1), front(0.302), rim(0.262, 1), wall(0.165, 1, 0.08)]
    const path = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal').getSpacedPoints(lite ? 14 : 30)
    const axisY = iy + (urban ? 0.1 : 0.06)
    const outward = path.map((p) => {
      const u = p.x / FOOT_L + BOOT_CENTRE
      return new THREE.Vector3(p.x - X(Math.min(0.3, u)), p.y - axisY, p.z - s * shape.centre(u) * FOOT_W).normalize()
    })
    const thick = path.map(() => 0.0013)
    const half = path.map(() => (urban ? 0.015 : 0.0125))
    const lifted = path.map((p, i) => p.clone().addScaledVector(outward[i], 0.0013))
    fabricParts.push(sweep(lifted, outward, thick, half, 8, 6))

    // Ratchet buckle where the strap ends on the outside of the ankle.
    const end = lifted[lifted.length - 1]
    const t = new THREE.Vector3().subVectors(end, lifted[lifted.length - 3]).normalize()
    const n = outward[outward.length - 1].clone().addScaledVector(t, -outward[outward.length - 1].dot(t)).normalize()
    const b = new THREE.Vector3().crossVectors(t, n)
    const basis = new THREE.Matrix4().makeBasis(t, n, b)
    const body = new THREE.BoxGeometry(0.03, 0.0055, 0.018).applyMatrix4(basis)
    body.translate(end.x + n.x * 0.003 - t.x * 0.008, end.y + n.y * 0.003 - t.y * 0.008, end.z + n.z * 0.003 - t.z * 0.008)
    const lever = new THREE.BoxGeometry(0.022, 0.0022, 0.008).applyMatrix4(basis)
    lever.translate(end.x + n.x * 0.0062 - t.x * 0.007, end.y + n.y * 0.0062 - t.y * 0.007, end.z + n.z * 0.0062 - t.z * 0.007)
    darkParts.push(body)
    accentParts.push(lever)
  }

  if (urban) {
    // Cuff pivots over the ankle bones.
    const rivetG = new THREE.CylinderGeometry(0.008, 0.008, 0.003, 16)
    for (const side of [-1, 1]) {
      const phi = shape.wallPhi(0.17, 0.072)
      const nrm = normalAt(0.17, side, phi)
      metalParts.push(placed(rivetG, at(0.17, side, phi).addScaledVector(nrm, 0.001), nrm, new THREE.Vector3(0, 1, 0)))
    }
    rivetG.dispose()
  }

  /* ---------- frame: one-piece box section with slotted side plates ---------- */
  const fo = frameOutline(geo.wheelX, geo.wheelR, geo.frameTop, 'slots')
  const plate = new THREE.Shape(fo.outer.map(([x, y]) => new THREE.Vector2(x, y)))
  for (const h of fo.holes) plate.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))))
  const RAIL = 0.0036
  const railG = new THREE.ExtrudeGeometry(plate, {
    depth: RAIL,
    curveSegments: lite ? 4 : 8,
    bevelEnabled: true,
    bevelThickness: 0.0009,
    bevelSize: 0.0009,
    bevelSegments: lite ? 1 : 2,
  })
  const gap = 0.0125 + 0.001 // half the wheel width plus clearance
  const outerZ = gap + RAIL
  const first = geo.wheelX[0]
  const last = geo.wheelX[geo.wheelX.length - 1]
  // Bridge joining the side plates along the top.
  const nb = lite ? 16 : 36
  const bridgePath = Array.from({ length: nb + 1 }, (_, i) => {
    const x = first + ((last - first) * i) / nb
    return new THREE.Vector3(x, fo.topAt(x) - 0.0016, 0)
  })
  const bridgeG = sweep(
    bridgePath,
    bridgePath.map(() => new THREE.Vector3(0, 1, 0)),
    bridgePath.map(() => 0.0016),
    bridgePath.map(() => outerZ),
    8,
    8,
  )
  // Short mount bosses under the boot's two bolts.
  const halfMount = urban ? 0.0835 : 0.0975
  const bossShape = roundedRect(0.034, outerZ * 2, 0.007)
  const mounts = [-halfMount, halfMount].map((x) => {
    const base = fo.topAt(x) - 0.003
    const g = new THREE.ExtrudeGeometry(bossShape, { depth: geo.frameTop - base + 0.0005, curveSegments: 4, bevelEnabled: false })
    g.rotateX(-Math.PI / 2)
    g.translate(x, base, 0)
    return g
  })
  const axleBossG = new THREE.CylinderGeometry(fo.boss * 0.8, fo.boss * 0.8, 0.0026, lite ? 16 : 28)
  axleBossG.rotateX(Math.PI / 2)
  const boltG = new THREE.CylinderGeometry(fo.boss * 0.42, fo.boss * 0.42, 0.0024, 6)
  boltG.rotateX(Math.PI / 2)
  const axleBosses: [number, number, number][] = []
  for (const [ax, ay] of fo.axles) {
    for (const side of [-1, 1]) {
      const z = side * (outerZ + 0.0014)
      axleBosses.push([ax, ay, z])
      metalParts.push(boltG.clone().translate(ax, ay, z + side * 0.0019))
    }
  }
  // Plates, bridge and bosses: one aluminium mesh. The extrusions are non-indexed, so the rest follow suit.
  const frameG = mergeGeometries([
    mergeAt(railG, [
      [0, 0, gap],
      [0, 0, -outerZ],
    ]),
    bridgeG.toNonIndexed(),
    ...mounts,
    mergeAt(axleBossG, axleBosses).toNonIndexed(),
    ...accentParts.map((g) => g.toNonIndexed()),
  ])
  accentParts.forEach((g) => g.dispose())
  railG.dispose()
  bridgeG.dispose()
  mounts.forEach((g) => g.dispose())
  axleBossG.dispose()
  boltG.dispose()
  const frame = new THREE.Mesh(frameG, mats.frame)
  frame.castShadow = true
  group.add(frame)

  /* ---------- wheels: narrow bullet-profile tyres on spoked hubs ---------- */
  const R = geo.wheelR
  const hw = 0.012
  const prof: THREE.Vector2[] = [new THREE.Vector2(0.024, -hw)]
  const steps = lite ? 10 : 16
  for (let i = 0; i <= steps; i++) {
    const t = -1 + (2 * i) / steps
    // Pointed at the centre line, like a race wheel.
    prof.push(new THREE.Vector2(R - 0.011 * Math.abs(t) ** 1.7, t * hw))
  }
  prof.push(new THREE.Vector2(0.024, hw))
  const tyreG = new THREE.LatheGeometry(prof, lite ? 28 : 48)
  tyreG.rotateX(Math.PI / 2)
  const hubG = new THREE.CylinderGeometry(0.025, 0.025, 0.025, lite ? 14 : 24)
  hubG.rotateX(Math.PI / 2)
  const spokeG = new THREE.BoxGeometry(0.044, 0.005, 0.026)
  const axles = geo.wheelX.map((wx): [number, number, number] => [wx, R, 0])
  const tyresG = mergeAt(tyreG, axles)
  darkParts.unshift(mergeAt(hubG, axles))
  const spokesG = mergeGeometries([0, 1, 2, 3, 4].map((k) => spokeG.clone().rotateZ((k * Math.PI) / 5)))
  tyreG.dispose()
  hubG.dispose()
  spokeG.dispose()
  const tyres = new THREE.Mesh(tyresG, mats.wheel)
  tyres.castShadow = true
  group.add(tyres)
  const spokes = axles.map(([x, y, z]) => {
    const sp = new THREE.Mesh(spokesG, mats.frame)
    sp.position.set(x, y, z)
    group.add(sp)
    return sp
  })

  /* ---------- merged small parts ---------- */
  const fabricG = mergeGeometries(fabricParts)
  const metalG = mergeGeometries(metalParts)
  const darkG = mergeGeometries(darkParts)
  const laceG = mergeGeometries(laceParts)
  for (const g of [...fabricParts, ...metalParts, ...darkParts, ...laceParts]) g.dispose()
  const fabric = new THREE.Mesh(fabricG, mats.fabric)
  fabric.name = 'padding'
  fabric.castShadow = true
  group.add(fabric, new THREE.Mesh(metalG, mats.bolt), new THREE.Mesh(darkG, mats.hub), new THREE.Mesh(laceG, mats.lace))

  track(shell, soleG, frameG, tyresG, spokesG, fabricG, metalG, darkG, laceG)
  return { group, spokes }
}

/**
 * The shell as one indexed grid: rows run heel to toe, columns run from the medial sole edge
 * over the top to the lateral sole edge. Column bands are aligned with the material edges
 * (lower shell, upper, top or lining), so each band is one draw group with a clean border.
 */
function shellGeometry(shape: BootShape, s: 1 | -1, iy: number, lite: boolean): THREE.BufferGeometry {
  const NU = lite ? 40 : 76
  const [n1, n2, n3] = lite ? [4, 3, 4] : [7, 6, 6]
  const M = n1 + n2 + n3
  const J = 2 * M
  const cols = J + 1
  const pos = new Float32Array((NU + 1) * cols * 3)
  const uv = new Float32Array((NU + 1) * cols * 2)
  const rowU = new Float32Array(NU + 1)
  const phis = new Float32Array(M + 1)
  const p = new THREE.Vector3()
  for (let i = 0; i <= NU; i++) {
    // Rows bunch up at the heel and toe, where the outline turns fastest.
    const u = (U_TIP * (1 - Math.cos((Math.PI * i) / NU))) / 2
    rowU[i] = u
    const H = shape.crown(u) + SOLE
    const phiWrap = H > 0 ? Math.min(PHI_COLLAR, (2 / Math.PI) * Math.asin(Math.min(1, (shape.wrap(u) + SOLE) / H))) : 0
    let k = 0
    for (let j = 0; j <= n1; j++) phis[k++] = (phiWrap * j) / n1
    for (let j = 1; j <= n2; j++) phis[k++] = phiWrap + ((PHI_COLLAR - phiWrap) * j) / n2
    for (let j = 1; j <= n3; j++) phis[k++] = PHI_COLLAR + ((1 - PHI_COLLAR) * j) / n3
    let arc = 0
    for (let j = 0; j <= J; j++) {
      const side = j <= M ? -1 : 1
      shape.point(u, side, phis[j <= M ? j : J - j], p)
      const o = i * cols + j
      const x = X(p.x)
      const y = iy + p.y
      const z = s * p.z * FOOT_W
      if (j > 0) arc += Math.hypot(x - pos[o * 3 - 3], y - pos[o * 3 - 2], z - pos[o * 3 - 1])
      pos[o * 3] = x
      pos[o * 3 + 1] = y
      pos[o * 3 + 2] = z
      uv[o * 2] = x
      uv[o * 2 + 1] = arc
    }
  }
  const bands: number[][] = [[], [], []]
  for (let i = 0; i < NU; i++) {
    const open = (rowU[i] + rowU[i + 1]) / 2 < shape.open
    for (let j = 0; j < J; j++) {
      const m = Math.min(j, J - 1 - j)
      const band = m < n1 ? 0 : m < n1 + n2 ? 1 : open ? 2 : 1
      const a = i * cols + j
      const b = a + 1
      const c = a + cols
      const d = c + 1
      // Outward-facing winding; mirroring the left skate flips it.
      if (s > 0) bands[band].push(a, b, c, b, d, c)
      else bands[band].push(a, c, b, b, c, d)
    }
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex([...bands[0], ...bands[1], ...bands[2]])
  g.addGroup(0, bands[0].length, 0)
  g.addGroup(bands[0].length, bands[1].length, 1)
  g.addGroup(bands[0].length + bands[1].length, bands[2].length, 2)
  g.computeVertexNormals()
  // The heel row is a vertical line and the toe row a point: share normals across them so
  // there is no crease down the back of the heel or a pinch at the toe tip.
  const nrm = g.attributes.normal as THREE.BufferAttribute
  const v = new THREE.Vector3()
  for (let j = 0; j <= M; j++) {
    const a = j
    const b = J - j
    v.set(nrm.getX(a) + nrm.getX(b), nrm.getY(a) + nrm.getY(b), nrm.getZ(a) + nrm.getZ(b)).normalize()
    nrm.setXYZ(a, v.x, v.y, v.z)
    nrm.setXYZ(b, v.x, v.y, v.z)
  }
  v.set(0, 0, 0)
  for (let j = 0; j <= J; j++) v.x += nrm.getX(NU * cols + j)
  for (let j = 0; j <= J; j++) {
    v.y += nrm.getY(NU * cols + j)
    v.z += nrm.getZ(NU * cols + j)
  }
  v.normalize()
  for (let j = 0; j <= J; j++) nrm.setXYZ(NU * cols + j, v.x, v.y, v.z)
  return g
}

/**
 * Sweeps a rounded cross-section along a path and caps both ends. At each point the section's
 * half-sizes are `rn` along `normals[i]` and `rb` along the binormal; `exp` > 2 squares it off.
 * Faces point outward because the frame (tangent, normal, binormal) is right-handed.
 */
function sweep(path: THREE.Vector3[], normals: THREE.Vector3[], rn: number[], rb: number[], ring: number, exp: number): THREE.BufferGeometry {
  const n = path.length
  const pos = new Float32Array((n * ring + 2) * 3)
  const uv = new Float32Array((n * ring + 2) * 2)
  const t = new THREE.Vector3()
  const nn = new THREE.Vector3()
  const bb = new THREE.Vector3()
  const se = (v: number) => Math.sign(v) * Math.abs(v) ** (2 / exp)
  for (let i = 0; i < n; i++) {
    t.subVectors(path[Math.min(n - 1, i + 1)], path[Math.max(0, i - 1)]).normalize()
    nn.copy(normals[i]).addScaledVector(t, -normals[i].dot(t)).normalize()
    bb.crossVectors(t, nn)
    for (let k = 0; k < ring; k++) {
      const a = (2 * Math.PI * k) / ring
      const cn = rn[i] * se(Math.cos(a))
      const cb = rb[i] * se(Math.sin(a))
      const o = i * ring + k
      pos[o * 3] = path[i].x + nn.x * cn + bb.x * cb
      pos[o * 3 + 1] = path[i].y + nn.y * cn + bb.y * cb
      pos[o * 3 + 2] = path[i].z + nn.z * cn + bb.z * cb
      uv[o * 2] = i / (n - 1)
      uv[o * 2 + 1] = k / ring
    }
  }
  const c0 = n * ring
  const c1 = c0 + 1
  pos.set([path[0].x, path[0].y, path[0].z], c0 * 3)
  pos.set([path[n - 1].x, path[n - 1].y, path[n - 1].z], c1 * 3)
  const idx: number[] = []
  for (let i = 0; i < n - 1; i++) {
    for (let k = 0; k < ring; k++) {
      const a = i * ring + k
      const b = i * ring + ((k + 1) % ring)
      idx.push(a, b, a + ring, b, b + ring, a + ring)
    }
  }
  const lastRow = (n - 1) * ring
  for (let k = 0; k < ring; k++) {
    idx.push(c0, (k + 1) % ring, k)
    idx.push(c1, lastRow + k, lastRow + ((k + 1) % ring))
  }
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

function roundedRect(w: number, d: number, r: number): THREE.Shape {
  const x = w / 2
  const y = d / 2
  const sh = new THREE.Shape()
  sh.moveTo(-x + r, -y)
  sh.lineTo(x - r, -y)
  sh.quadraticCurveTo(x, -y, x, -y + r)
  sh.lineTo(x, y - r)
  sh.quadraticCurveTo(x, y, x - r, y)
  sh.lineTo(-x + r, y)
  sh.quadraticCurveTo(-x, y, -x, y - r)
  sh.lineTo(-x, -y + r)
  sh.quadraticCurveTo(-x, -y, -x + r, -y)
  return sh
}

function makeTwillTexture(): THREE.CanvasTexture {
  const n = 64
  const cv = document.createElement('canvas')
  cv.width = cv.height = n
  const g = cv.getContext('2d')!
  const cell = n / 8
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      // 2×2 twill: diagonal runs of light and dark tows.
      const on = ((x + y) >> 1) % 2 === 0
      const grad = g.createLinearGradient(x * cell, y * cell, (x + (on ? 1 : 0)) * cell, (y + (on ? 0 : 1)) * cell)
      grad.addColorStop(0, on ? '#ffffff' : '#c8c8c8')
      grad.addColorStop(1, on ? '#d9d9d9' : '#a8a8a8')
      g.fillStyle = grad
      g.fillRect(x * cell, y * cell, cell, cell)
    }
  }
  const t = new THREE.CanvasTexture(cv)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}
