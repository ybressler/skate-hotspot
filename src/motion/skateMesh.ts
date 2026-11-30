import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { frameOutline } from '../domain/frameShape'
import { lastOutline } from '../domain/geometry'
import type { ZoneId } from '../domain/types'
import { DEFAULT_GEO, type Geo } from './kinematics'

/**
 * One skate as a three.js group, shared by the motion lab and the 3D marking view.
 * Local frame: origin at the wheel contact centre, x forward, y up, z to the skater's right.
 */

export const FOOT_L = 0.265
export const FOOT_W = 0.1
/** Fraction of boot length that sits above the frame centre. */
export const BOOT_CENTRE = 0.455
/** Urban cuffs rise about 5.5 cm higher than a low speed cuff. */
export const URBAN_CUFF_RISE = 0.055

/** Spot positions on the boot: [u fraction of length, h metres above insole, v fraction of width (+ lateral)]. */
const ZONE3D: Record<ZoneId, [number, number, number]> = {
  'toe-tips': [0.99, 0.016, -0.1],
  'toe-tops': [0.88, 0.034, 0],
  met1: [0.73, 0.02, -0.53],
  met5: [0.64, 0.018, 0.53],
  ball: [0.7, -0.004, -0.05],
  'met5-base': [0.45, 0.018, 0.47],
  navicular: [0.37, 0.036, -0.45],
  arch: [0.45, 0.004, -0.25],
  instep: [0.45, 0.07, 0],
  'med-malleolus': [0.19, 0.074, -0.43],
  'lat-malleolus': [0.15, 0.062, 0.43],
  'heel-back': [-0.035, 0.045, 0],
  'heel-sides': [0.08, 0.028, -0.37],
  'heel-bottom': [0.12, -0.004, 0],
  achilles: [-0.02, 0.1, 0],
  'cuff-front': [0.31, 0.1, 0],
  'cuff-inner': [0.13, 0.118, -0.43],
  'cuff-outer': [0.13, 0.118, 0.43],
}

/** Shell top height along the boot (fraction of length → metres above insole), from the 2D side profile. */
const TOP: [number, number][] = [
  [-0.05, 0.123],
  [0.11, 0.117],
  [0.19, 0.11],
  [0.27, 0.104],
  [0.325, 0.099],
  [0.345, 0.092],
  [0.38, 0.081],
  [0.43, 0.071],
  [0.5, 0.062],
  [0.6, 0.053],
  [0.7, 0.046],
  [0.82, 0.04],
  [0.92, 0.035],
  [0.975, 0.03],
  [1.05, 0.02],
]
/** Urban shells are taller at the cuff and a little fuller over the toes. */
const TOP_URBAN: [number, number][] = [
  [-0.05, 0.178],
  [0.12, 0.178],
  [0.26, 0.172],
  [0.33, 0.15],
  [0.37, 0.115],
  [0.43, 0.085],
  [0.5, 0.072],
  [0.6, 0.062],
  [0.7, 0.055],
  [0.82, 0.049],
  [0.92, 0.043],
  [0.975, 0.036],
  [1.05, 0.024],
]

export function topAt(u: number, urban = false) {
  const table = urban ? TOP_URBAN : TOP
  for (let i = 0; i < table.length - 1; i++) {
    const [u0, h0] = table[i]
    const [u1, h1] = table[i + 1]
    if (u >= u0 && u <= u1) return h0 + ((h1 - h0) * (u - u0)) / (u1 - u0)
  }
  return u < table[0][0] ? table[0][1] : table[table.length - 1][1]
}

export function zoneLocal(zone: ZoneId, s: 1 | -1, geo: Geo = DEFAULT_GEO): THREE.Vector3 {
  const [u, h, v] = ZONE3D[zone]
  const rise = geo.kind === 'urban' && zone.startsWith('cuff') ? URBAN_CUFF_RISE : 0
  return new THREE.Vector3(u * FOOT_L - BOOT_CENTRE * FOOT_L, geo.insoleY + h + rise, s * v * FOOT_W)
}

export interface SkateMaterials {
  carbon: THREE.MeshPhysicalMaterial
  /** Matte upper (tongue and opening) on top of the shell. */
  upper: THREE.MeshStandardMaterial
  plastic: THREE.MeshStandardMaterial
  frame: THREE.MeshStandardMaterial
  bolt: THREE.MeshStandardMaterial
  wheel: THREE.MeshStandardMaterial
  hub: THREE.MeshStandardMaterial
}

export interface SkateColors {
  carbon: string
  frame: string
  wheel: string
  hub: string
}

export function makeSkateMaterials(c: SkateColors): { mats: SkateMaterials; dispose: () => void } {
  const twill = makeTwillTexture()
  twill.wrapS = twill.wrapT = THREE.RepeatWrapping
  twill.repeat.set(140, 140)
  const mats: SkateMaterials = {
    carbon: new THREE.MeshPhysicalMaterial({ color: c.carbon, roughness: 0.45, metalness: 0.1, clearcoat: 1, clearcoatRoughness: 0.2, map: twill }),
    upper: new THREE.MeshStandardMaterial({ color: c.hub, roughness: 0.85, metalness: 0 }),
    plastic: new THREE.MeshStandardMaterial({ color: c.carbon, roughness: 0.55, metalness: 0 }),
    // Anodised aluminium: bright, slightly brushed.
    frame: new THREE.MeshStandardMaterial({ color: c.frame, roughness: 0.26, metalness: 0.8 }),
    bolt: new THREE.MeshStandardMaterial({ color: '#c9d0d8', roughness: 0.22, metalness: 1 }),
    wheel: new THREE.MeshStandardMaterial({ color: c.wheel, roughness: 0.62, metalness: 0 }),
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
  mats.upper.color.set(c.hub)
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

/**
 * Builds boot, frame and wheels for one skate. Geometries are handed to `track` for disposal.
 * Parts that never move relative to each other share one mesh per material, so a skate costs
 * about a dozen draw calls rather than fifty. Tyres and hubs are round, so only spokes turn.
 */
export function buildSkate(geo: Geo, s: 1 | -1, mats: SkateMaterials, track: (...d: { dispose(): void }[]) => void): SkateMesh {
  const urban = geo.kind === 'urban'
  const shellMat = urban ? mats.plastic : mats.carbon
  const group = new THREE.Group()
  /** Bolt heads and rivets, all in one mesh. */
  const boltParts: THREE.BufferGeometry[] = []

  /* ---------- boot: plan outline extruded upward, top following the side profile ---------- */
  const outline = lastOutline(FOOT_L, FOOT_W)
  const pts = new THREE.SplineCurve(outline.map(([u, v]) => new THREE.Vector2(u - BOOT_CENTRE * FOOT_L, -s * v))).getPoints(90)
  const g = new THREE.ExtrudeGeometry(new THREE.Shape(pts), {
    depth: 1,
    steps: 8,
    curveSegments: 4,
    bevelEnabled: true,
    bevelThickness: 0.004,
    bevelSize: 0.005,
    bevelSegments: 3,
  })
  g.rotateX(-Math.PI / 2)
  const pos = g.attributes.position
  const SOLE = 0.007
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i)
    const y = pos.getY(i)
    const z = pos.getZ(i)
    const u = (x + BOOT_CENTRE * FOOT_L) / FOOT_L
    const k = Math.min(1, Math.max(0, y))
    const top = topAt(u, urban)
    const ny = -SOLE + k * (top + SOLE) + (y > 1 ? (y - 1) * 0.6 : y < 0 ? y * 0.6 : 0)
    const taper = 1 - k * (u < 0.35 ? 0.08 : u > 0.7 ? 0.18 : 0.1)
    pos.setXYZ(i, x, geo.insoleY + ny, z * taper)
  }
  g.computeVertexNormals()
  // Extrude groups: 0 = caps (top and sole), 1 = walls. The top reads as a matte upper.
  const boot = new THREE.Mesh(g, [mats.upper, shellMat])
  boot.castShadow = true
  group.add(boot)
  track(g)

  if (urban) {
    const rivetG = new THREE.CylinderGeometry(0.009, 0.009, 0.004, 16)
    rivetG.rotateX(Math.PI / 2)
    const strapG = new THREE.BoxGeometry(0.03, 0.012, FOOT_W * 0.95)
    track(strapG)
    for (const side of [-1, 1]) boltParts.push(rivetG.clone().translate(0.17 * FOOT_L - BOOT_CENTRE * FOOT_L, geo.insoleY + 0.072, side * FOOT_W * 0.45))
    const strap = new THREE.Mesh(strapG, mats.hub)
    strap.position.set(0.22 * FOOT_L - BOOT_CENTRE * FOOT_L, geo.insoleY + 0.15, 0)
    strap.rotation.z = -0.5
    group.add(strap)
  }

  // Cuff roll and lace cover.
  const rollCurve = new THREE.CatmullRomCurve3(
    [0.33, 0.25, 0.15, 0.05, -0.04, 0.05, 0.15, 0.25, 0.33].map((u, i) => {
      const side = i < 4 ? 1 : i > 4 ? -1 : 0
      return new THREE.Vector3(u * FOOT_L - BOOT_CENTRE * FOOT_L, geo.insoleY + topAt(u, urban) + 0.002, side * s * FOOT_W * (0.36 + (u > 0.25 ? -0.06 : 0)))
    }),
  )
  const rollG = new THREE.TubeGeometry(rollCurve, 40, 0.007, 8, false)
  const laceG = new THREE.BoxGeometry(FOOT_L * 0.36, 0.006, FOOT_W * 0.28)
  track(rollG, laceG)
  group.add(new THREE.Mesh(rollG, shellMat))
  const lace = new THREE.Mesh(laceG, mats.hub)
  lace.position.set(0.56 * FOOT_L - BOOT_CENTRE * FOOT_L, geo.insoleY + topAt(0.56, urban) + 0.004, 0)
  lace.rotation.z = -0.32
  group.add(lace)

  /* ---------- frame: two arched truss rails, mount pads, axle bosses ---------- */
  const fo = frameOutline(geo.wheelX, geo.wheelR, geo.frameTop)
  const shape = new THREE.Shape(fo.outer.map(([x, y]) => new THREE.Vector2(x, y)))
  for (const h of fo.holes) shape.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))))
  const RAIL = 0.0032
  const railG = new THREE.ExtrudeGeometry(shape, {
    depth: RAIL,
    curveSegments: 6,
    bevelEnabled: true,
    bevelThickness: 0.0007,
    bevelSize: 0.0007,
    bevelSegments: 1,
  })
  const gap = 0.0125 + 0.001 // half the wheel width plus clearance
  const halfMount = urban ? 0.0835 : 0.0975
  const padG = new THREE.BoxGeometry(0.032, 0.008, gap * 2 + RAIL * 2)
  const bossG = new THREE.CylinderGeometry(fo.boss * 0.82, fo.boss * 0.82, 0.003, 24)
  bossG.rotateX(Math.PI / 2)
  const boltG = new THREE.CylinderGeometry(fo.boss * 0.45, fo.boss * 0.45, 0.0025, 6)
  boltG.rotateX(Math.PI / 2)
  const bosses: [number, number, number][] = []
  for (const [ax, ay] of fo.axles) {
    for (const side of [-1, 1]) {
      const z = side * (gap + RAIL + 0.0015)
      bosses.push([ax, ay, z])
      boltParts.push(boltG.clone().translate(ax, ay, z + side * 0.002))
    }
  }
  // Rails, mount pads and axle bosses: one aluminium mesh. The rail extrusion is non-indexed, so the rest follow suit.
  const frameG = mergeGeometries([
    mergeAt(railG, [
      [0, 0, gap],
      [0, 0, -gap - RAIL],
    ]),
    mergeAt(padG, [
      [-halfMount, geo.frameTop + 0.002, 0],
      [halfMount, geo.frameTop + 0.002, 0],
    ]).toNonIndexed(),
    mergeAt(bossG, bosses).toNonIndexed(),
  ])
  const frame = new THREE.Mesh(frameG, mats.frame)
  frame.castShadow = true
  group.add(frame)
  const boltsG = mergeGeometries(boltParts)
  group.add(new THREE.Mesh(boltsG, mats.bolt))
  track(frameG, boltsG)

  /* ---------- wheels: narrow bullet-profile tyres on spoked hubs ---------- */
  const R = geo.wheelR
  const hw = 0.012
  const prof: THREE.Vector2[] = [new THREE.Vector2(0.024, -hw)]
  for (let i = 0; i <= 16; i++) {
    const t = -1 + (2 * i) / 16
    // Pointed at the centre line, like a race wheel.
    prof.push(new THREE.Vector2(R - 0.011 * Math.abs(t) ** 1.7, t * hw))
  }
  prof.push(new THREE.Vector2(0.024, hw))
  const tyreG = new THREE.LatheGeometry(prof, 48)
  tyreG.rotateX(Math.PI / 2)
  const hubG = new THREE.CylinderGeometry(0.025, 0.025, 0.025, 24)
  hubG.rotateX(Math.PI / 2)
  const spokeG = new THREE.BoxGeometry(0.044, 0.005, 0.026)
  const axles = geo.wheelX.map((wx): [number, number, number] => [wx, R, 0])
  const tyresG = mergeAt(tyreG, axles)
  const hubsG = mergeAt(hubG, axles)
  const spokesG = mergeGeometries([0, 1, 2, 3, 4].map((k) => spokeG.clone().rotateZ((k * Math.PI) / 5)))
  track(tyresG, hubsG, spokesG)
  const tyres = new THREE.Mesh(tyresG, mats.wheel)
  tyres.castShadow = true
  group.add(tyres, new THREE.Mesh(hubsG, mats.hub))
  const spokes = axles.map(([x, y, z]) => {
    const sp = new THREE.Mesh(spokesG, mats.frame)
    sp.position.set(x, y, z)
    group.add(sp)
    return sp
  })

  return { group, spokes }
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
