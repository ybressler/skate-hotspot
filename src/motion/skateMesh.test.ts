import * as THREE from 'three'
import { describe, expect, it } from 'vitest'
import type { SkateKind, WheelSetup } from '../domain/equipment'
import { ZONES } from '../domain/zones'
import { geoFor } from './kinematics'
import { buildSkate, zoneLocal, type SkateMaterials } from './skateMesh'

const material = new THREE.MeshBasicMaterial()
const mats = new Proxy({}, { get: () => material }) as unknown as SkateMaterials
const noop = () => {}

function triangles(group: THREE.Group) {
  let tris = 0
  let draws = 0
  group.traverse((o) => {
    const m = o as THREE.Mesh
    if (!m.isMesh) return
    const g = m.geometry
    tris += (g.index ? g.index.count : g.attributes.position.count) / 3
    draws += Math.max(1, g.groups.length)
  })
  return { tris, draws }
}

const SETUPS: [WheelSetup, SkateKind][] = [
  ['4x110', 'speed'],
  ['3x125', 'speed'],
  ['4x80', 'urban'],
]

describe('skate mesh', () => {
  it.each(SETUPS)('%s %s stays within its triangle and draw-call budget', (setup, kind) => {
    const full = triangles(buildSkate(geoFor(setup, kind), 1, mats, noop).group)
    const lite = triangles(buildSkate(geoFor(setup, kind), 1, mats, noop, true).group)
    // The machined frame (truss pockets with polished chamfers) and spoked hubs are most of the budget.
    expect(full.tris).toBeLessThan(34_000)
    expect(lite.tris).toBeLessThan(full.tris * 0.6)
    // Urban skates add a cuff assembly (cuff, liner, rivets) that hinges on its own.
    expect(full.draws).toBeLessThanOrEqual(kind === 'urban' ? 18 : 16)
  })

  // Plantar spots sit under the foot, inside the boot; everything else should touch the surface.
  const onSurface = ZONES.filter((z) => !['ball', 'arch', 'heel-bottom'].includes(z.id))

  it.each(['speed', 'urban'] as const)('every %s spot sits on the boot, on both feet', (kind) => {
    const geo = geoFor(kind === 'urban' ? '4x80' : '4x110', kind)
    for (const s of [1, -1] as const) {
      const { group } = buildSkate(geo, s, mats, noop)
      // The shell and the padding (collar, tongue, strap) are what a spot can rest on; on urban
      // skates also the cuff and the liner, which sit in the hinged cuff group.
      const tris: THREE.Triangle[] = []
      group.updateMatrixWorld(true)
      for (const name of ['shell', 'padding', 'cuff', 'liner']) {
        const mesh = group.getObjectByName(name) as THREE.Mesh | undefined
        if (!mesh) continue
        const g = mesh.geometry
        const p = g.attributes.position
        const idx = g.index!
        for (let i = 0; i < idx.count; i += 3) {
          const v = [0, 1, 2].map((k) => new THREE.Vector3().fromBufferAttribute(p, idx.getX(i + k)).applyMatrix4(mesh.matrixWorld))
          tris.push(new THREE.Triangle(v[0], v[1], v[2]))
        }
      }
      const closest = new THREE.Vector3()
      for (const z of onSurface) {
        const at = zoneLocal(z.id, s, geo)
        const d = Math.min(...tris.map((t) => t.closestPointToPoint(at, closest).distanceTo(at)))
        expect(d, `${z.id} (${kind}, ${s > 0 ? 'right' : 'left'}) is ${(d * 1000).toFixed(1)} mm from the boot`).toBeLessThan(0.006)
        // Spots on the side walls sit on the matching side of the boot.
        if (z.id === 'met1' || z.id === 'med-malleolus') expect(Math.sign(at.z)).toBe(-s)
        if (z.id === 'met5' || z.id === 'lat-malleolus' || z.id === 'cuff-outer') expect(Math.sign(at.z)).toBe(s)
      }
    }
  })
})
