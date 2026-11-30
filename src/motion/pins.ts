import * as THREE from 'three'
import { PIN_RANGE, PIN_VIEWS } from '../domain/pins'
import type { PinPoint, ZoneId } from '../domain/types'
import { ZONES, type ViewId } from '../domain/zones'
import type { Geo } from './kinematics'
import { BOOT_CENTRE, FOOT_L, FOOT_W, zoneLocal } from './skateMesh'

/**
 * Pins on the 3D boot: from a point on the surface to anatomical coordinates and back, and
 * which spot a pin is nearest. Points are in skate space (see skateMesh.ts), with an urban
 * cuff upright, as the marking view shows it.
 */

/** Meshes a pin can rest on: the boot and its soft parts, an urban cuff and liner, the sole and laces. */
export const PIN_SURFACES: ReadonlySet<string> = new Set(['shell', 'padding', 'cuff', 'liner', 'sole', 'laces'])
/** Parts that hide the boot behind them, so a tap on them drops nothing. Other trim (eyelets, rivets, the buckle) is see-through. */
const OCCLUDERS: ReadonlySet<string> = new Set(['frame', 'tyres', 'spokes'])

const clamp = (n: number, [lo, hi]: readonly [number, number]) => Math.min(hi, Math.max(lo, n))
/** Rounds like the saved session does (sanitize.ts), so a pin survives a reload unchanged. */
const round = (n: number, perUnit: number) => Math.round(n * perUnit) / perUnit

/** Pin coordinates for a point on the boot. `normal` is the surface's outward normal there. */
export function pinFromLocal(p: THREE.Vector3, normal: THREE.Vector3, s: 1 | -1, geo: Geo): PinPoint {
  return {
    u: round(clamp(p.x / FOOT_L + BOOT_CENTRE, PIN_RANGE.u), 1000),
    v: round(clamp((s * p.z) / FOOT_W, PIN_RANGE.v), 1000),
    h: round(clamp((p.y - geo.insoleY) * 1000, PIN_RANGE.h), 10),
    view: viewFacing(normal, s),
  }
}

/** The inverse of pinFromLocal: where a pin sits on this skate (the left one is mirrored). */
export function pinLocal(pin: PinPoint, s: 1 | -1, geo: Geo, out = new THREE.Vector3()): THREE.Vector3 {
  return out.set((pin.u - BOOT_CENTRE) * FOOT_L, geo.insoleY + pin.h / 1000, s * pin.v * FOOT_W)
}

/**
 * The drawing view that looks most squarely at a surface with this normal. Top and bottom
 * both go to the plan view, which draws the foot from above with the sole showing through.
 */
export function viewFacing(n: THREE.Vector3, s: 1 | -1): ViewId {
  const score: Record<ViewId, number> = { plan: Math.abs(n.y), medial: -s * n.z, lateral: s * n.z, rear: -n.x }
  let best: ViewId = 'plan'
  for (const v of PIN_VIEWS) if (score[v] > score[best]) best = v
  return best
}

/**
 * The direction a pin's surface faces, as far as its view tells: out of the side for medial and
 * lateral, back for rear, and up for plan (down for a pin under the sole).
 */
export function pinFacing(pin: PinPoint, s: 1 | -1, out = new THREE.Vector3()): THREE.Vector3 {
  switch (pin.view) {
    case 'plan':
      return out.set(0, pin.h < -3 ? -1 : 1, 0)
    case 'medial':
      return out.set(0, 0, -s)
    case 'lateral':
      return out.set(0, 0, s)
    case 'rear':
      return out.set(-1, 0, 0)
  }
}

/** Every spot's position on this skate, for finding the one nearest a pin. */
export function zonePoints(s: 1 | -1, geo: Geo): { zone: ZoneId; at: THREE.Vector3 }[] {
  return ZONES.flatMap((z) => {
    const at = zoneLocal(z.id, s, geo)
    // A spot on both sides of the heel is placed on the inside; count its mirror image too.
    return z.side === 'both' ? [{ zone: z.id, at }, { zone: z.id, at: at.clone().setZ(-at.z) }] : [{ zone: z.id, at }]
  })
}

/** The spot nearest a point, by straight-line distance. Ties go to the earlier spot in the catalogue. */
export function nearestZone(p: THREE.Vector3, points: { zone: ZoneId; at: THREE.Vector3 }[]): ZoneId {
  let best = points[0]
  let d = Infinity
  for (const q of points) {
    const dq = q.at.distanceToSquared(p)
    if (dq < d) {
      d = dq
      best = q
    }
  }
  return best.zone
}

export interface BootHit {
  /** Skate space. */
  point: THREE.Vector3
  /** Outward surface normal, skate space. */
  normal: THREE.Vector3
}

const _m = new THREE.Matrix3()
const _m4 = new THREE.Matrix4()
const UP = new THREE.Vector3(0, 1, 0)
const FORWARD = new THREE.Vector3(1, 0, 0)

/**
 * The first point on the boot along the raycaster's ray, unless the frame or a wheel is in the
 * way. `skate` is the skate's group; it must have up-to-date world matrices. Leave out the
 * normal when only the nearest spot matters (an aim following the pointer): it costs four rays.
 */
export function pickBoot(raycaster: THREE.Raycaster, skate: THREE.Object3D, withNormal = true): BootHit | undefined {
  const dir = raycaster.ray.direction.clone()
  for (const hit of raycaster.intersectObject(skate, true)) {
    const name = hit.object.name
    if (OCCLUDERS.has(name)) return undefined
    if (!PIN_SURFACES.has(name) || !hit.face) continue
    const normal = withNormal ? surfaceNormal(raycaster, surfacesOf(skate), hit, dir) : dir.clone().negate()
    return { point: skate.worldToLocal(hit.point.clone()), normal: toLocalDir(normal, skate) }
  }
  return undefined
}

/**
 * Moves a stored pin onto the boot's surface: looks back along the way its surface faces and
 * takes the hit closest to the stored point. That puts pins on the surface after a change of
 * skate, and gives each one a true normal for deciding when it faces the camera.
 * Falls back to the stored point and facing if nothing is within reach.
 */
export function snapToBoot(raycaster: THREE.Raycaster, skate: THREE.Object3D, p: THREE.Vector3, facing: THREE.Vector3): BootHit {
  const target = skate.localToWorld(p.clone())
  const dir = toWorldDir(facing.clone().negate(), skate)
  const surfaces = surfacesOf(skate)
  const hit = nearestOnRay(raycaster, surfaces, target.clone().addScaledVector(dir, -0.03), dir, target, 0.012)
  if (!hit) return { point: p.clone(), normal: facing.clone() }
  return { point: skate.worldToLocal(hit.point.clone()), normal: toLocalDir(surfaceNormal(raycaster, surfaces, hit, dir), skate) }
}

/**
 * The outward normal around a hit, from where four parallel rays 3 mm to each side meet the
 * surface. A single triangle's normal can't be trusted on thin parts: a tap on the edge of the
 * strap or the collar would read as facing up or down. Falls back to the triangle's normal at a
 * silhouette, where a neighbouring ray misses.
 */
function surfaceNormal(raycaster: THREE.Raycaster, surfaces: THREE.Object3D[], hit: THREE.Intersection, dir: THREE.Vector3): THREE.Vector3 {
  const R = 0.003
  const a = new THREE.Vector3().crossVectors(dir, Math.abs(dir.y) < 0.9 ? UP : FORWARD).normalize()
  const b = new THREE.Vector3().crossVectors(dir, a)
  const near = (axis: THREE.Vector3, k: number) => {
    const origin = hit.point.clone().addScaledVector(dir, -0.03).addScaledVector(axis, k * R)
    return nearestOnRay(raycaster, surfaces, origin, dir, hit.point, 0.012)?.point
  }
  const [a1, a0, b1, b0] = [near(a, 1), near(a, -1), near(b, 1), near(b, -1)]
  const n =
    a1 && a0 && b1 && b0
      ? new THREE.Vector3().crossVectors(a1.sub(a0), b1.sub(b0))
      : hit.face!.normal.clone().applyMatrix3(_m.getNormalMatrix(hit.object.matrixWorld))
  n.normalize()
  // Seen along the ray, the outer side faces back toward where the ray came from.
  return n.dot(dir) > 0 ? n.negate() : n
}

/** Of the surfaces a ray crosses, the hit closest to `target`, if any is within `within`. */
function nearestOnRay(raycaster: THREE.Raycaster, surfaces: THREE.Object3D[], origin: THREE.Vector3, dir: THREE.Vector3, target: THREE.Vector3, within: number) {
  raycaster.set(origin, dir)
  raycaster.far = 0.1
  let best: THREE.Intersection | undefined
  let bestD = within
  for (const h of raycaster.intersectObjects(surfaces, false)) {
    const d = h.point.distanceTo(target)
    if (d < bestD && h.face) {
      best = h
      bestD = d
    }
  }
  raycaster.far = Infinity
  return best
}

function surfacesOf(skate: THREE.Object3D): THREE.Object3D[] {
  const out: THREE.Object3D[] = []
  skate.traverse((o) => PIN_SURFACES.has(o.name) && out.push(o))
  return out
}

function toLocalDir(d: THREE.Vector3, o: THREE.Object3D): THREE.Vector3 {
  return d.clone().transformDirection(_m4.copy(o.matrixWorld).invert())
}

function toWorldDir(d: THREE.Vector3, o: THREE.Object3D): THREE.Vector3 {
  return d.clone().transformDirection(o.matrixWorld)
}
