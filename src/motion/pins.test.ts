import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import type { SkateKind } from '../domain/equipment'
import type { ZoneId } from '../domain/types'
import { ZONES } from '../domain/zones'
import { geoFor } from './kinematics'
import { nearestZone, pickBoot, pinFacing, pinFromLocal, pinLocal, snapToBoot, viewFacing, zonePoints } from './pins'
import { BOOT_CENTRE, buildSkate, FOOT_L, zoneLocal, type SkateMaterials } from './skateMesh'

const material = new THREE.MeshBasicMaterial()
const mats = new Proxy({}, { get: () => material }) as unknown as SkateMaterials
const noop = () => {}
const X = (u: number) => (u - BOOT_CENTRE) * FOOT_L

const KINDS: SkateKind[] = ['speed', 'urban']
const geoOf = (kind: SkateKind) => geoFor(kind === 'urban' ? '4x80' : '4x110', kind)

function skate(kind: SkateKind, s: 1 | -1) {
  const { group } = buildSkate(geoOf(kind), s, mats, noop)
  group.updateMatrixWorld(true)
  return group
}

/** Shoots a ray at the skate from `from` (skate space) in direction `dir`. */
function shoot(group: THREE.Group, from: [number, number, number], dir: [number, number, number]) {
  const rc = new THREE.Raycaster(new THREE.Vector3(...from), new THREE.Vector3(...dir).normalize())
  return pickBoot(rc, group)
}

describe('pins', () => {
  it.each(KINDS)('every %s spot, pinned, is named after itself on both feet', (kind) => {
    const geo = geoOf(kind)
    for (const s of [1, -1] as const) {
      const points = zonePoints(s, geo)
      for (const z of ZONES) {
        const pin = pinFromLocal(zoneLocal(z.id, s, geo), new THREE.Vector3(0, 1, 0), s, geo)
        expect(nearestZone(pinLocal(pin, s, geo), points), `${z.id} (${kind}, ${s})`).toBe(z.id)
      }
    }
  })

  it('maps to anatomical terms: u from the heel, v + lateral, h in mm above the insole, mirrored on the left', () => {
    const geo = geoOf('speed')
    const up = new THREE.Vector3(0, 1, 0)
    const right = pinFromLocal(new THREE.Vector3(X(0.6), geo.insoleY + 0.03, 0.04), up, 1, geo)
    const left = pinFromLocal(new THREE.Vector3(X(0.6), geo.insoleY + 0.03, -0.04), up, -1, geo)
    expect(right).toEqual({ u: 0.6, v: 0.4, h: 30, view: 'plan' })
    expect(left).toEqual(right)
    expect(pinLocal(left, -1, geo).toArray().map((n) => +n.toFixed(6))).toEqual([X(0.6), geo.insoleY + 0.03, -0.04].map((n) => +n.toFixed(6)))
  })

  it('picks the drawing view that faces the surface: top and bottom both go to the plan', () => {
    expect(viewFacing(new THREE.Vector3(0, 0, -1), 1)).toBe('medial')
    expect(viewFacing(new THREE.Vector3(0, 0, -1), -1)).toBe('lateral')
    expect(viewFacing(new THREE.Vector3(-0.9, 0.3, 0.2), 1)).toBe('rear')
    expect(viewFacing(new THREE.Vector3(0.2, -0.95, 0.1), 1)).toBe('plan')
  })

  const CASES: { name: string; zone: ZoneId; view: string; from: (s: 1 | -1, iy: number) => [number, number, number]; dir: (s: 1 | -1) => [number, number, number] }[] = [
    { name: 'the back of the heel, from behind', zone: 'heel-back', view: 'rear', from: (_s, iy) => [-0.5, iy + 0.045, 0.004], dir: () => [1, 0, 0] },
    { name: 'the outside of the heel', zone: 'heel-sides', view: 'lateral', from: (s, iy) => [X(0.08), iy + 0.026, s * 0.5], dir: (s) => [0, 0, -s] },
    { name: 'the inner ankle bone', zone: 'med-malleolus', view: 'medial', from: (s, iy) => [X(0.19), iy + 0.074, -s * 0.5], dir: (s) => [0, 0, s] },
    { name: 'the top of the toes, from above', zone: 'toe-tops', view: 'plan', from: (_s, iy) => [X(0.88), iy + 0.5, 0.004], dir: () => [0, -1, 0] },
  ]

  for (const kind of KINDS) {
    for (const c of CASES) {
      it(`a tap on ${c.name} (${kind}) lands on the boot and is named after the right spot`, () => {
        for (const s of [1, -1] as const) {
          const group = skate(kind, s)
          const geo = geoOf(kind)
          const hit = shoot(group, c.from(s, geo.insoleY), c.dir(s))
          expect(hit, `${c.name}, ${s}`).toBeDefined()
          const pin = pinFromLocal(hit!.point, hit!.normal, s, geo)
          expect(pin.view, `${c.name}, ${s}`).toBe(c.view)
          expect(nearestZone(hit!.point, zonePoints(s, geo)), `${c.name}, ${s}`).toBe(c.zone)
        }
      })
    }
  }

  it('drops nothing through the frame or the wheels', () => {
    const group = skate('speed', 1)
    expect(shoot(group, [0, -0.2, 0], [0, 1, 0])).toBeUndefined()
    expect(shoot(group, [0.05, 0.05, 0.5], [0, 0, -1])).toBeUndefined()
  })

  it.each(KINDS)('a saved %s pin settles back onto the surface, facing out', (kind) => {
    const geo = geoOf(kind)
    for (const s of [1, -1] as const) {
      const group = skate(kind, s)
      for (const c of CASES) {
        const hit = shoot(group, c.from(s, geo.insoleY), c.dir(s))!
        const pin = pinFromLocal(hit.point, hit.normal, s, geo)
        const at = snapToBoot(new THREE.Raycaster(), group, pinLocal(pin, s, geo), pinFacing(pin, s))
        expect(at.point.distanceTo(hit.point), `${c.name} (${s})`).toBeLessThan(0.001)
        expect(at.normal.dot(hit.normal), `${c.name} (${s})`).toBeGreaterThan(0.5)
      }
    }
  })

  it('a pin from a speed boot finds the surface of an urban one', () => {
    const speed = geoOf('speed')
    const urban = geoOf('urban')
    const hit = shoot(skate('speed', 1), [-0.5, speed.insoleY + 0.03, 0.004], [1, 0, 0])!
    const pin = pinFromLocal(hit.point, hit.normal, 1, speed)
    const group = skate('urban', 1)
    const p = pinLocal(pin, 1, urban)
    const at = snapToBoot(new THREE.Raycaster(), group, p, pinFacing(pin, 1))
    const back = shoot(group, [-0.5, at.point.y, at.point.z], [1, 0, 0])!
    expect(at.point.distanceTo(back.point)).toBeLessThan(0.001)
  })
})
