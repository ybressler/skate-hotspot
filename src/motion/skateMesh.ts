import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { BOOTS, type BootId, type BootLook } from '../domain/equipment'
import { frameOutline } from '../domain/frameShape'
import { offsetOutline } from '../domain/geometry'
import type { ZoneId } from '../domain/types'
import { BOOT_L, BOOT_W, bootShape, PHI_COLLAR, SOLE, U_TIP, type BootShape } from './bootShape'
import { DEFAULT_GEO, type Geo } from './kinematics'
import { BUNCH_END, BUNCH_START, overlay, phiAtHeight } from './bootParts'
import { mergeAt, placed, roundedRect, splitGroups, sweep } from './meshKit'
import { buildCuff, CUFF_LEAN, cuffPoint, cuffT, PIVOT_H, PIVOT_U, urbanShellTrim } from './urbanBoot'

/**
 * One skate as a three.js group, shared by the motion lab and the 3D marking view.
 * Local frame: origin at the wheel contact centre, x forward, y up, z to the skater's right.
 */

export const FOOT_L = BOOT_L
export const FOOT_W = BOOT_W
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

/** On urban skates the cuff covers the ankle: these spots sit on it rather than on the shell. */
const ON_CUFF: Partial<Record<ZoneId, { deg: number; h: number } | 'front'>> = {
  'med-malleolus': { deg: -90, h: 0.074 },
  'lat-malleolus': { deg: 90, h: 0.062 },
  achilles: { deg: 0, h: 0.1 },
  'cuff-inner': { deg: -90, h: 0.172 },
  'cuff-outer': { deg: 90, h: 0.172 },
  'cuff-front': 'front',
}

/** Spots that ride on an urban cuff, so they swing with it in the motion lab. */
export const CUFF_ZONES = Object.keys(ON_CUFF) as ZoneId[]

/** Extra rows of stitching above the carbon edge, metres: the Slipstream's pinstripes. */
const STITCH_ROWS: Partial<Record<BootId, number[]>> = {
  'bont-slipstream': [0, 0.0065, 0.011],
}

/** Height of the aluminium mounting blocks under boots that have them. */
const BLOCK = 0.0042

/**
 * The Semi Race III's rigid plastic cuff: it wraps the heel from one side to the other as far
 * forward as u = CUFF_U1, from a lower edge that dips to the hinge rivet over the ankle bone up
 * to just under the padded collar. Heights are metres above the insole.
 */
const CUFF_U1 = 0.3
const CUFF_GAP = 0.0012
const CUFF_THICK = 0.0026
const CUFF_RIVET_U = 0.165
const CUFF_LOW: [number, number][] = [
  [0, 0.07],
  [0.09, 0.068],
  [0.165, 0.062],
  [0.24, 0.08],
  [0.3, 0.092],
]
function cuffEdges(shape: BootShape, u: number, side: number): [number, number] {
  let lo = CUFF_LOW[CUFF_LOW.length - 1][1]
  for (let i = 1; i < CUFF_LOW.length; i++) {
    const [u0, h0] = CUFF_LOW[i - 1]
    const [u1, h1] = CUFF_LOW[i]
    if (u <= u1) {
      const k = (u - u0) / (u1 - u0)
      lo = h0 + (h1 - h0) * (k * k * (3 - 2 * k))
      break
    }
  }
  let hi = shape.point(u, side, PHI_COLLAR).y - 0.008
  // Round the two front corners.
  const r = 0.045
  if (u > CUFF_U1 - r) {
    const d = Math.min(1, (u - (CUFF_U1 - r)) / r)
    const cut = 0.014 * (1 - Math.sqrt(1 - d * d))
    lo += cut
    hi -= cut
  }
  return [lo, hi]
}
const onCuff = (shape: BootShape, u: number, side: number, h: number) => {
  if (!BOOTS[shape.boot].look.plasticCuff || u > CUFF_U1) return false
  const [lo, hi] = cuffEdges(shape, u, side)
  return h >= lo && h <= hi
}

export function zoneLocal(zone: ZoneId, s: 1 | -1, geo: Geo = DEFAULT_GEO): THREE.Vector3 {
  const shape = bootShape(geo.boot)
  const z = ZONE3D[zone]
  const out = new THREE.Vector3()
  const cuff = geo.kind === 'urban' ? ON_CUFF[zone] : undefined
  if (cuff) {
    // Local to the pivot (the left foot is mirrored at the end, like every other spot).
    if (cuff === 'front') out.set(0.062, 0.12, 0).applyMatrix4(new THREE.Matrix4().makeRotationZ(-CUFF_LEAN))
    else {
      const th = (cuff.deg * Math.PI) / 180
      cuffPoint(th, cuffT(th, cuff.h), 1, -LIFT, out)
    }
    out.x += X(PIVOT_U)
    out.y += geo.insoleY + PIVOT_H
    out.z *= s
    return out
  }
  switch (z.at) {
    case 'wall': {
      const phi = shape.wallPhi(z.u, z.side, z.h)
      const p = shape.point(z.u, z.side, phi)
      const n = shape.normal(z.u, z.side, phi, FOOT_W)
      const lift = LIFT + (onCuff(shape, z.u, z.side, z.h) ? CUFF_GAP + CUFF_THICK : 0)
      out.set(X(p.x), p.y + n.y * lift, p.z * FOOT_W + n.z * lift)
      break
    }
    case 'crown':
      out.set(X(z.u), shape.crown(z.u) + shape.lift(z.u) + z.lift, shape.centre(z.u) * FOOT_W)
      break
    case 'tongue':
      out.set(X(z.u) + shape.tongueT * 0.5 + LIFT + 0.002, shape.tongue(z.u) + 0.002, shape.centre(z.u) * FOOT_W)
      break
    case 'collar': {
      const p = shape.point(z.u, z.side, PHI_COLLAR)
      out.set(X(p.x), p.y + 0.008, p.z * FOOT_W + z.side * 0.005)
      break
    }
    case 'back': {
      const p = shape.point(0, 1, shape.wallPhi(0, 1, z.h))
      out.set(X(p.x) - LIFT - 0.001 - (onCuff(shape, 0, 1, z.h) ? CUFF_GAP + CUFF_THICK : 0), z.h, 0)
      break
    }
    case 'tip': {
      // The toe box rounds down to the sole: find where it passes height h.
      let lo = 0.9
      let hi = U_TIP
      for (let i = 0; i < 24; i++) {
        const mid = (lo + hi) / 2
        if (shape.crown(mid) + shape.lift(mid) > z.h) lo = mid
        else hi = mid
      }
      out.set(X(lo) + LIFT + 0.001, z.h, shape.centre(lo) * FOOT_W)
      break
    }
    case 'inside':
      out.set(X(z.u), z.h + shape.lift(z.u), z.v * FOOT_W)
      break
  }
  out.y += geo.insoleY
  out.z *= s
  return out
}

export interface SkateMaterials {
  /** Lower shell and heel counter: carbon under clearcoat, in the boot's weave. Also the aero helmet. */
  carbon: THREE.MeshPhysicalMaterial
  /** Synthetic upper over the toes and sides, in the boot's finish. */
  upper: THREE.MeshPhysicalMaterial
  /** Padded collar, tongue, strap and lining. */
  fabric: THREE.MeshStandardMaterial
  lace: THREE.MeshStandardMaterial
  /** Stitching and buckle levers. */
  trim: THREE.MeshStandardMaterial
  /** Soles, toe caps and moulded trim. */
  plastic: THREE.MeshStandardMaterial
  /** Urban lower shell: satin moulded plastic in the dark colour. */
  shell: THREE.MeshPhysicalMaterial
  /** Urban cuff, or the Semi Race III's plastic cuff: satin moulded plastic. */
  cuff: THREE.MeshPhysicalMaterial
  /** Anodised frame plates, bridge and spokes: brushed metal under a dyed finish. */
  frame: THREE.MeshPhysicalMaterial
  /** Bare polished aluminium: machined edges, bolts, eyelets, bearings and mounting blocks. */
  bolt: THREE.MeshStandardMaterial
  wheel: THREE.MeshPhysicalMaterial
  hub: THREE.MeshStandardMaterial
}

/** Colours that follow the page theme. The boot's own colours come from its stock look. */
export interface SkateColors {
  frame: string
  wheel: string
  hub: string
}

/** Anodising darkens the dye a little compared with the flat colour token. */
const ANODISED = 0.82

type Weave = BootLook['weave']

/** `lite` drops the costlier shader features (brushed anisotropy, sheen) for weak devices. */
export function makeSkateMaterials(c: SkateColors, lite = false): { mats: SkateMaterials; dispose: () => void } {
  const weaves: Record<Weave, THREE.Texture> = {
    // Tows about 1.5–2 mm wide, as on a 3K twill; finer than that only shimmers into moiré.
    twill: weaveTexture(makeTwillTexture(['#ffffff', '#d9d9d9', '#c8c8c8', '#a8a8a8']), 90),
    // Silver thread woven through the tows: bright, high-contrast squares that glint.
    silver: weaveTexture(makeTwillTexture(['#ffffff', '#ececec', '#a2a2a2', '#868686']), 70),
    forged: weaveTexture(makeForgedTexture(), 6),
    none: weaveTexture(makeTwillTexture(['#ffffff', '#d9d9d9', '#c8c8c8', '#a8a8a8']), 90),
  }
  const holo = makeHoloTexture()
  holo.wrapS = holo.wrapT = THREE.RepeatWrapping
  holo.repeat.set(9, 9)
  const mats: SkateMaterials = {
    carbon: new THREE.MeshPhysicalMaterial({ roughness: 0.42, metalness: 0.15, clearcoat: 1, clearcoatRoughness: 0.12, map: weaves.twill }),
    upper: new THREE.MeshPhysicalMaterial({ iridescenceIOR: 1.45 }),
    fabric: new THREE.MeshStandardMaterial({ roughness: 0.92, metalness: 0 }),
    lace: new THREE.MeshStandardMaterial({ roughness: 0.7, metalness: 0 }),
    trim: new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0.1 }),
    plastic: new THREE.MeshStandardMaterial({ roughness: 0.5, metalness: 0 }),
    shell: new THREE.MeshPhysicalMaterial({ roughness: 0.42, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.35 }),
    cuff: new THREE.MeshPhysicalMaterial({ roughness: 0.45, metalness: 0, clearcoat: 0.35, clearcoatRoughness: 0.35 }),
    // Anodised 7075: dyed metal with brushing marks running along the frame.
    frame: new THREE.MeshPhysicalMaterial({
      color: new THREE.Color(c.frame).multiplyScalar(ANODISED),
      roughness: 0.3,
      metalness: 1,
      anisotropy: lite ? 0 : 0.65,
      clearcoat: lite ? 0 : 0.25,
      clearcoatRoughness: 0.2,
    }),
    bolt: new THREE.MeshStandardMaterial({ color: '#d4dae1', roughness: 0.16, metalness: 1 }),
    // Soft urethane: a faint sheen at grazing angles reads as a slightly translucent tyre.
    wheel: new THREE.MeshPhysicalMaterial({
      color: c.wheel,
      roughness: 0.55,
      metalness: 0,
      sheen: lite ? 0 : 0.8,
      sheenRoughness: 0.5,
      sheenColor: '#ffffff',
      clearcoat: lite ? 0 : 0.2,
      clearcoatRoughness: 0.4,
    }),
    hub: new THREE.MeshStandardMaterial({ color: c.hub, roughness: 0.35, metalness: 0.6 }),
  }
  mats.carbon.userData.weaves = weaves
  mats.upper.userData.holo = holo
  return {
    mats,
    dispose: () => {
      Object.values(weaves).forEach((t) => t.dispose())
      holo.dispose()
      Object.values(mats).forEach((m) => m.dispose())
    },
  }
}

export function setSkateColors(mats: SkateMaterials, c: SkateColors) {
  mats.frame.color.set(c.frame).multiplyScalar(ANODISED)
  mats.wheel.color.set(c.wheel)
  mats.hub.color.set(c.hub)
}

/** How each finish of the upper catches the light. */
const FINISH: Record<BootLook['finish'], Partial<THREE.MeshPhysicalMaterialParameters> & { film?: [number, number] }> = {
  // A pearl coat: a thin-film sheen that shifts slightly with the viewing angle.
  pearl: { roughness: 0.3, metalness: 0.2, clearcoat: 1, clearcoatRoughness: 0.06, iridescence: 0.6, film: [220, 680] },
  // Holographic foil: mirror-bright, with rainbow ripples that slide as the boot turns.
  holo: { roughness: 0.14, metalness: 0.8, clearcoat: 1, clearcoatRoughness: 0.04, iridescence: 1, film: [120, 940] },
  gloss: { roughness: 0.2, metalness: 0.05, clearcoat: 1, clearcoatRoughness: 0.05, iridescence: 0 },
  // Microfibre or leather-look skin: soft, with only a faint sheen.
  matte: { roughness: 0.62, metalness: 0, clearcoat: 0.12, clearcoatRoughness: 0.55, iridescence: 0 },
}

/** How the resin over each weave reflects. */
const WEAVE: Record<Weave, { roughness: number; metalness: number }> = {
  twill: { roughness: 0.42, metalness: 0.15 },
  silver: { roughness: 0.3, metalness: 0.55 },
  forged: { roughness: 0.34, metalness: 0.2 },
  none: { roughness: 0.42, metalness: 0.15 },
}

/** Dresses the shared materials in one boot's stock colours, finish and weave. */
export function dressSkate(mats: SkateMaterials, look: BootLook) {
  // Plain assignment, so the physical material's setters notice when iridescence turns on or off.
  const { film, ...finish } = FINISH[look.finish]
  Object.assign(mats.upper, finish, film ? { iridescenceThicknessMinimum: film[0], iridescenceThicknessMaximum: film[1] } : {})
  mats.upper.color.set(look.upper)
  const holo: THREE.Texture | undefined = mats.upper.userData.holo
  if (holo) {
    const map = look.finish === 'holo' ? holo : null
    if (mats.upper.iridescenceThicknessMap !== map) {
      mats.upper.iridescenceThicknessMap = map
      mats.upper.needsUpdate = true
    }
  }
  const weaves: Record<Weave, THREE.Texture> | undefined = mats.carbon.userData.weaves
  if (weaves) mats.carbon.map = weaves[look.weave]
  Object.assign(mats.carbon, WEAVE[look.weave])
  mats.carbon.color.set(look.carbon)
  mats.plastic.color.set(look.carbon)
  mats.shell.color.set(look.carbon)
  mats.cuff.color.set(look.plasticCuff ?? look.upper)
  mats.fabric.color.set(look.padding)
  mats.lace.color.set(look.laces)
  mats.trim.color.set(look.trim)
}

export interface SkateMesh {
  group: THREE.Group
  /** The spokes of each wheel, centred on its axle: set rotation.z to turn the wheels. */
  spokes: THREE.Mesh[]
  /** Urban only: the cuff assembly, hinged at `pivot`. Set node.rotation.z to swing it with the shin. */
  cuff?: { node: THREE.Group; pivot: THREE.Vector3 }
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
  const { look, mount } = BOOTS[geo.boot]
  dressSkate(mats, look)
  const shape = bootShape(geo.boot)
  // A distance boot with a tall plastic cuff laces further forward and has a second strap.
  const tall = !!look.plasticCuff
  // Boots on aluminium mounting blocks stand on them, with a thinner carbon sole above.
  const blocks = mount.lateral === 'frame-slots'
  const iy = geo.insoleY
  const group = new THREE.Group()
  const fabricParts: THREE.BufferGeometry[] = []
  const metalParts: THREE.BufferGeometry[] = []
  const darkParts: THREE.BufferGeometry[] = []
  const laceParts: THREE.BufferGeometry[] = []
  const soleParts: THREE.BufferGeometry[] = []
  /** Stitching and buckle levers, in the boot's trim colour. */
  const trimParts: THREE.BufferGeometry[] = []
  /** Non-indexed polished parts (extrusions), merged without conversion. */
  const metalFlat: THREE.BufferGeometry[] = []
  /** A point on the boot surface in skate coordinates. */
  const at = (u: number, side: number, phi: number) => {
    const p = shape.point(u, side, phi)
    return new THREE.Vector3(X(p.x), iy + p.y, s * p.z * FOOT_W)
  }
  const normalAt = (u: number, side: number, phi: number) => {
    const n = shape.normal(u, side, phi, FOOT_W)
    return new THREE.Vector3(0, n.y, s * n.z)
  }
  /** A point on the boot's centre line at height y, for telling outward from inward. */
  const axis = (u: number, y: number) => new THREE.Vector3(X(u), y, s * shape.centre(u) * FOOT_W)

  /* ---------- shell: lower shell, glossy upper and lining as one smooth surface ---------- */
  const shell = shellGeometry(shape, s, iy, lite)
  const boot = new THREE.Mesh(shell, [urban ? mats.shell : mats.carbon, urban ? mats.shell : mats.upper, mats.fabric])
  boot.name = 'shell'
  boot.castShadow = true
  group.add(boot)

  // Sole plate, traced from the shell's bottom edge and a little proud of it, so it reads as its
  // own part. It bends with the toe spring; the heel pitch thickens it at the back. Urban soles
  // are chunkier: a treaded band at the bottom, a groove, then the sole proper.
  {
    // Urban soles are three stacked layers, so each gets a coarser outline.
    const n = urban ? (lite ? 28 : 52) : lite ? 40 : 80
    const us = Array.from({ length: n + 1 }, (_, i) => (U_TIP * (1 - Math.cos((Math.PI * i) / n))) / 2)
    const edge = (u: number, side: number): readonly [number, number] => {
      const p = shape.point(u, side, 0)
      return [p.x * FOOT_L, p.z * FOOT_W]
    }
    const outline = [...us.slice(0, -1).map((u) => edge(u, 1)), ...us.slice(1).reverse().map((u) => edge(u, -1))]
    const soleTop = iy - SOLE + 0.002
    const layer = (rim: readonly (readonly [number, number])[], from: number, to: number) => {
      const depth = to - from
      const g = new THREE.ExtrudeGeometry(new THREE.Shape(rim.map(([x, v]) => new THREE.Vector2(x - BOOT_CENTRE * FOOT_L, -s * v))), {
        depth,
        curveSegments: 1,
        bevelEnabled: true,
        bevelThickness: 0.0005,
        bevelSize: 0.0005,
        bevelSegments: 1,
      })
      g.rotateX(-Math.PI / 2)
      const pos = g.attributes.position
      for (let i = 0; i < pos.count; i++) {
        const u = pos.getX(i) / FOOT_L + BOOT_CENTRE
        const y = pos.getY(i)
        // The sole's underside follows only the toe spring; its top follows the shell.
        const lift = to >= soleTop - 1e-6 && y > depth / 2 ? shape.lift(u) : shape.spring(u)
        pos.setY(i, from + y + lift)
      }
      g.computeVertexNormals()
      soleParts.push(g)
    }
    if (urban) {
      const tread = offsetOutline(outline, 0.0016).map(([x, v], i, all) => {
        // Lugs: every few points the edge steps out a little.
        const out = Math.floor(i / 3) % 2 ? 0.0007 : 0
        const [nx, nv] = all[(i + 1) % all.length]
        const len = Math.hypot(nx - x, nv - v) || 1
        return [x + ((nv - v) / len) * out, v - ((nx - x) / len) * out] as const
      })
      layer(tread, geo.frameTop, geo.frameTop + 0.0042)
      layer(offsetOutline(outline, 0.0006), geo.frameTop + 0.0042, geo.frameTop + 0.0058)
      layer(offsetOutline(outline, 0.0015), geo.frameTop + 0.0058, soleTop)
    } else {
      layer(offsetOutline(outline, 0.0014), geo.frameTop + (blocks ? BLOCK : 0), soleTop)
    }
  }

  /* ---------- stitched seam where the carbon meets the upper (some boots add parallel rows) ---------- */
  if (!urban) {
    // Each stitch is one flat quad facing out: from any distance a box reads the same.
    const stitchG = new THREE.PlaneGeometry(1, 1)
    const SPACING = 0.0036
    // φ of a line `d` metres above the carbon edge.
    const rowPhi = (u: number, d: number) => {
      const H = shape.crown(u) + SOLE
      return H > 0 ? Math.min(PHI_COLLAR, (2 / Math.PI) * Math.asin(Math.min(1, (shape.wrap(u) + SOLE + d) / H))) : 0
    }
    for (const [d, side] of (STITCH_ROWS[geo.boot] ?? [0]).flatMap((d) => [[d, -1] as const, [d, 1] as const])) {
      let run = 0
      let prev: THREE.Vector3 | undefined
      const steps = lite ? 160 : 320
      for (let i = 0; i <= steps; i++) {
        const u = 0.1 + ((0.965 - 0.1) * i) / steps
        // Around the heel the carbon runs right up to the collar: no seam there.
        if (shape.wrap(u) + d > shape.collar(u) - 0.006) {
          prev = undefined
          continue
        }
        const phi = rowPhi(u, d)
        const p = at(u, side, phi)
        if (prev) run += p.distanceTo(prev)
        prev = p
        if (run < SPACING) continue
        run = 0
        const t = at(u + 0.002, side, rowPhi(u + 0.002, d)).sub(p).normalize()
        const nrm = normalAt(u, side, phi)
        nrm.addScaledVector(t, -nrm.dot(t)).normalize()
        // Just below the line, on the carbon side, slightly raised.
        const down = new THREE.Vector3().crossVectors(t, nrm)
        if (down.y > 0) down.negate()
        if (new THREE.Vector3().crossVectors(t, down).dot(nrm) < 0) t.negate()
        const m = new THREE.Matrix4()
          .makeBasis(t.clone().multiplyScalar(0.0024), down.clone().multiplyScalar(0.0006), nrm.clone().multiplyScalar(0.0005))
          .setPosition(p.clone().addScaledVector(down, 0.0016).addScaledVector(nrm, 0.0004))
        trimParts.push(stitchG.clone().applyMatrix4(m))
      }
    }
    stitchG.dispose()
  }

  /* ---------- padded collar around the ankle opening (urban liners have theirs on the cuff) ---------- */
  if (!urban) {
    const uEnd = shape.open - 0.04
    const n = lite ? 18 : 34
    const path: THREE.Vector3[] = []
    const r: number[] = []
    const rUp: number[] = []
    const rBack = 0.0072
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
  const uToe = urban ? 0.64 : tall ? 0.83 : 0.75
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
      thick.push(shape.tongueT * (0.5 + 0.35 * (1 - f)) * (0.6 + 0.4 * end))
      half.push(shape.tongueHW * (1 - 0.25 * f) * (0.75 + 0.25 * end))
    }
    for (let k = 0; k <= n; k++) {
      const t = new THREE.Vector3().subVectors(path[Math.min(n, k + 1)], path[Math.max(0, k - 1)])
      ups.push(new THREE.Vector3(-t.y, t.x, 0).normalize())
    }
    fabricParts.push(sweep(path, ups, thick, half, lite ? 10 : 16, 3.2))
  }

  /* ---------- eyelets and laces ---------- */
  {
    // Urban laces run through eyelets on the edges of the shell's throat, over the liner's tongue.
    const pairs = urban || tall ? 5 : 6
    const u0 = urban ? 0.42 : tall ? 0.58 : 0.44
    const u1 = urban ? 0.6 : tall ? 0.8 : 0.71
    const eyeG = new THREE.TorusGeometry(0.0027, 0.0009, 4, lite ? 8 : 10)
    const rows: THREE.Vector3[][] = []
    for (let i = 0; i < pairs; i++) {
      const u = u0 + ((u1 - u0) * i) / (pairs - 1)
      const phi = urban ? PHI_COLLAR - 0.035 : shape.archPhiAt(u, shape.tongueHW + 0.0045, FOOT_W)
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
      const top = iy + shape.tongue(u) + shape.tongueT * 0.5 + 0.0014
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

  /* ---------- straps and ratchet buckles (urban closures live on the cuff) ---------- */
  if (!urban) {
    /** A point `off` metres out from the wall at height h. */
    const wall = (u: number, side: number, h: number, off = 0.0024) => {
      const phi = shape.wallPhi(u, side, h)
      return at(u, side, phi).addScaledVector(normalAt(u, side, phi), off)
    }
    const rim = (u: number, side: number) => at(u, side, PHI_COLLAR).add(new THREE.Vector3(0, 0.0105, s * side * 0.004))
    /** Over the tongue at u, clear of its surface. */
    const front = (u: number) => {
      const e = 0.01
      const t = new THREE.Vector2(X(u + e) - X(u - e), shape.tongue(u + e) - shape.tongue(u - e))
      const n = new THREE.Vector2(-t.y, t.x).normalize()
      const d = shape.tongueT * 0.5 + 0.004
      return new THREE.Vector3(X(u) + n.x * d, iy + shape.tongue(u) + n.y * d, s * shape.centre(u) * FOOT_W)
    }
    /** Sweeps a strap through `ctrl`, facing away from `inside`, with a ratchet buckle on its end. */
    const strap = (ctrl: THREE.Vector3[], inside: (u: number, p: THREE.Vector3) => THREE.Vector3) => {
      const path = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal').getSpacedPoints(lite ? 14 : 30)
      const outward = path.map((p) => p.clone().sub(inside(p.x / FOOT_L + BOOT_CENTRE, p)).normalize())
      const thick = path.map(() => 0.0013)
      const half = path.map(() => 0.0125)
      const lifted = path.map((p, i) => p.clone().addScaledVector(outward[i], 0.0013))
      fabricParts.push(sweep(lifted, outward, thick, half, 8, 6))

      // The ratchet buckle where the strap ends on the outside.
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
      trimParts.push(lever)
    }
    if (tall) {
      // One strap round the top of the plastic cuff, buckled on the outside...
      const off = 0.0024 + CUFF_GAP + CUFF_THICK
      strap(
        [wall(0.2, -1, 0.146, off), wall(0.285, -1, 0.15, off), front(0.3), wall(0.275, 1, 0.148, off), wall(0.165, 1, 0.144, off)],
        (u, p) => axis(Math.min(0.18, u), p.y - 0.01),
      )
      // ...and one across the instep, down to a buckle low on the outside of the heel.
      strap([wall(0.52, -1, 0.045), wall(0.5, -1, 0.07), front(0.47), wall(0.43, 1, 0.062), wall(0.33, 1, 0.042)], (u) => axis(u, iy + 0.015))
    } else {
      strap([wall(0.22, -1, 0.07), rim(0.275, -1), front(0.302), rim(0.262, 1), wall(0.165, 1, 0.08)], (u) => axis(Math.min(0.3, u), iy + 0.06))
    }
  }

  /* ---------- parts laid over the shell: plastic cuff, toe cap, lace cover ---------- */
  if (tall) {
    // The Semi Race III's rigid cuff, hinged on a rivet over each ankle bone.
    const cuffG = overlay(
      at,
      {
        u0: 0,
        u1: CUFF_U1,
        lo: (u, side) => shape.wallPhi(u, side, cuffEdges(shape, u, side)[0]),
        hi: (u, side) => shape.wallPhi(u, side, cuffEdges(shape, u, side)[1]),
        gap: () => CUFF_GAP,
        thick: CUFF_THICK,
        rows: lite ? 12 : 22,
        cols: lite ? 5 : 9,
        spacing: BUNCH_START,
      },
      (_, p) => axis(0.45, p.y),
    )
    const cuffMesh = new THREE.Mesh(cuffG, mats.cuff)
    cuffMesh.name = 'cuff'
    cuffMesh.castShadow = true
    group.add(cuffMesh)
    track(cuffG)
    const dome = new THREE.SphereGeometry(0.0062, lite ? 10 : 16, lite ? 4 : 6, 0, Math.PI * 2, 0, Math.PI / 2).scale(1, 0.45, 1)
    for (const side of [-1, 1]) {
      const phi = shape.wallPhi(CUFF_RIVET_U, side, cuffEdges(shape, CUFF_RIVET_U, side)[0] + 0.011)
      const n = normalAt(CUFF_RIVET_U, side, phi)
      darkParts.push(placed(dome, at(CUFF_RIVET_U, side, phi).addScaledVector(n, CUFF_GAP + CUFF_THICK - 0.0004), n, new THREE.Vector3(0, 1, 0)))
    }
    dome.dispose()
  }
  if (look.toeCap) {
    // A rubber protector over the toe: a sliver at the sole along the sides, rising to cover the tip.
    const capH = (u: number) => {
      const k = Math.min(1, Math.max(0, (u - 0.8) / 0.12))
      return 0.007 + 0.024 * k * k * (3 - 2 * k)
    }
    const capG = overlay(
      at,
      {
        u0: 0.79,
        u1: U_TIP - 0.0005,
        lo: () => 0,
        hi: (u, side) => phiAtHeight(shape, u, side, shape.lift(u) - SOLE + capH(u)),
        gap: () => 0.0005,
        thick: 0.0018,
        rows: lite ? 8 : 14,
        cols: lite ? 4 : 7,
        spacing: BUNCH_END,
      },
      (_, p) => axis(0.6, p.y - 0.01),
    )
    soleParts.push(capG.toNonIndexed())
    capG.dispose()
  }
  if (look.laceCover) {
    // An anti-stretch lace cover over the back half of the laces, in the padding colour.
    const edge = (u: number) => shape.archPhiAt(u, shape.tongueHW + 0.011, FOOT_W)
    const coverG = overlay(
      at,
      {
        u0: 0.42,
        u1: 0.585,
        lo: edge,
        hi: () => 1,
        // Clear of the tongue and the laces over it at the centre line; close to the shell at the edges.
        gap: (u, phi) => {
          const k = Math.min(1, Math.max(0, (phi - edge(u)) / ((1 - edge(u)) * 0.55)))
          return 0.0028 + 0.0082 * k * k * (3 - 2 * k)
        },
        thick: 0.0016,
        rows: lite ? 8 : 16,
        cols: lite ? 6 : 10,
      },
      (u) => axis(u, iy - 0.01),
    )
    fabricParts.push(coverG)
  }

  /* ---------- urban: moulded trim on the shell, and the hinged cuff assembly ---------- */
  let cuff: SkateMesh['cuff']
  if (urban) {
    const tipU = U_TIP - 0.004
    const tip = new THREE.Vector3(X(tipU) + 0.0035, iy + 0.0095 + shape.lift(tipU), s * shape.centre(tipU) * FOOT_W)
    // Same matte plastic as the sole; extrusions are non-indexed, so the sweeps follow suit.
    for (const g of urbanShellTrim(shape, at, normalAt, tip, lite)) {
      soleParts.push(g.toNonIndexed())
      g.dispose()
    }
    const parts = buildCuff(s, lite)
    const node = new THREE.Group()
    const pivot = new THREE.Vector3(X(PIVOT_U), iy + PIVOT_H, 0)
    node.position.copy(pivot)
    const cuffMesh = new THREE.Mesh(parts.shell, mats.cuff)
    cuffMesh.name = 'cuff'
    cuffMesh.castShadow = true
    const liner = new THREE.Mesh(parts.fabric, mats.fabric)
    liner.name = 'liner'
    node.add(cuffMesh, liner, new THREE.Mesh(parts.metal, mats.bolt))
    group.add(node)
    track(parts.shell, parts.fabric, parts.metal)
    cuff = { node, pivot }
  }

  /* ---------- frame: machined plates with a truss of pockets, a bridge and two mount towers ---------- */
  const halfMount = urban ? 0.0835 : 0.0975
  const fo = frameOutline(geo.wheelX, geo.wheelR, geo.frameTop, [-halfMount, halfMount], urban ? 'urban' : 'race')
  const plate = new THREE.Shape(fo.outer.map(([x, y]) => new THREE.Vector2(x, y)))
  for (const h of fo.holes) plate.holes.push(new THREE.Path(h.map(([x, y]) => new THREE.Vector2(x, y))))
  // Thin walls with one flat chamfer on every edge. The faces stay anodised; the chamfers and
  // pocket walls are bare polished metal, like a CNC'd frame with diamond-cut edges.
  // Urban plates are thicker-walled.
  const RAIL = urban ? 0.0045 : 0.0028
  const CHAMFER = urban ? 0.0009 : 0.0007
  const railG = new THREE.ExtrudeGeometry(plate, { depth: RAIL, curveSegments: 1, bevelEnabled: true, bevelThickness: CHAMFER, bevelSize: CHAMFER, bevelSegments: 1 })
  const [railFaces, railEdges] = splitGroups(railG)
  railG.dispose()
  // Urban wheels are a touch wider (and rounder in profile).
  const hw = urban ? 0.0125 : 0.012
  const gap = hw + 0.0015 // half the wheel width plus clearance
  const outerFace = gap + RAIL + CHAMFER
  const bothSides = (g: THREE.BufferGeometry) => {
    const m = mergeAt(g, [
      [0, 0, gap],
      [0, 0, -gap - RAIL],
    ])
    g.dispose()
    return m
  }
  const first = geo.wheelX[0]
  const last = geo.wheelX[geo.wheelX.length - 1]
  // A narrow bridge joins the plates along the top, rising with them into the towers. On urban
  // frames it is a wider flat top that overhangs the plates: the mounting block the boot sits on.
  const nb = lite ? 24 : 56
  const bridgeT = urban ? 0.0018 : 0.0014
  const bridgePath = Array.from({ length: nb + 1 }, (_, i) => {
    const x = first + ((last - first) * i) / nb
    return new THREE.Vector3(x, fo.topAt(x) - bridgeT, 0)
  })
  const bridgeG = sweep(
    bridgePath,
    bridgePath.map(() => new THREE.Vector3(0, 1, 0)),
    bridgePath.map(() => bridgeT),
    bridgePath.map(() => (urban ? gap + RAIL + CHAMFER + 0.0012 : gap + RAIL * 0.5)),
    8,
    8,
  )
  // Wide, chamfered mounting pads on top of the towers, under the boot's two bolts.
  const PAD = 0.0022
  const padG = new THREE.ExtrudeGeometry(roundedRect(0.036, 0.042, 0.006), {
    depth: PAD,
    curveSegments: lite ? 2 : 4,
    bevelEnabled: true,
    bevelThickness: CHAMFER * 0.8,
    bevelSize: CHAMFER * 0.8,
    bevelSegments: 1,
  })
  padG.rotateX(-Math.PI / 2)
  const [padFaces, padEdges] = splitGroups(padG)
  padG.dispose()
  const padsAt: [number, number, number][] = urban ? [] : [-halfMount, halfMount].map((x) => [x, geo.frameTop - PAD - CHAMFER * 0.8, 0])
  // The boot's aluminium mounting blocks, standing on the pads under the carbon sole.
  if (blocks) {
    const blockG = new THREE.ExtrudeGeometry(roundedRect(0.03, 0.026, 0.005), {
      depth: BLOCK - 0.0008,
      curveSegments: lite ? 2 : 4,
      bevelEnabled: true,
      bevelThickness: 0.0004,
      bevelSize: 0.0004,
      bevelSegments: 1,
    })
    blockG.rotateX(-Math.PI / 2)
    metalFlat.push(mergeAt(blockG, [-halfMount, halfMount].map((x) => [x, geo.frameTop + 0.0004, 0])))
    blockG.dispose()
  }
  // Axles: socket-head bolts sitting flush in a polished counterbore, with spacers to the bearings.
  const ringG = new THREE.TorusGeometry(fo.boss * 0.56, 0.0007, 4, lite ? 14 : 22)
  const headG = new THREE.CylinderGeometry(fo.boss * 0.42, fo.boss * 0.42, 0.0011, lite ? 12 : 20).rotateX(Math.PI / 2)
  const socketG = new THREE.CylinderGeometry(fo.boss * 0.17, fo.boss * 0.17, 0.0008, 6).rotateX(Math.PI / 2)
  const spacerLen = gap - CHAMFER - hw
  const spacerG = new THREE.CylinderGeometry(0.0055, 0.0055, spacerLen, lite ? 10 : 16).rotateX(Math.PI / 2)
  for (const [ax, ay] of fo.axles) {
    for (const side of [-1, 1]) {
      metalParts.push(ringG.clone().translate(ax, ay, side * (outerFace + 0.0001)))
      metalParts.push(headG.clone().translate(ax, ay, side * (outerFace - 0.0001)))
      darkParts.push(socketG.clone().translate(ax, ay, side * (outerFace + 0.0004)))
      metalParts.push(spacerG.clone().translate(ax, ay, side * (hw + spacerLen / 2)))
    }
  }
  for (const g of [ringG, headG, socketG, spacerG]) g.dispose()
  const frameG = mergeGeometries([bothSides(railFaces), bridgeG.toNonIndexed(), ...(padsAt.length ? [mergeAt(padFaces, padsAt)] : [])])
  const edgesG = mergeGeometries([bothSides(railEdges), ...(padsAt.length ? [mergeAt(padEdges, padsAt)] : [])])
  for (const g of [bridgeG, padFaces, padEdges]) g.dispose()
  const frame = new THREE.Mesh(frameG, mats.frame)
  frame.name = 'frame'
  frame.castShadow = true
  group.add(frame)

  /* ---------- wheels: soft bullet-profile urethane on thin spoked hubs ---------- */
  const R = geo.wheelR
  const hubR = R * 0.58
  const prof: THREE.Vector2[] = [new THREE.Vector2(hubR, -hw)]
  const steps = lite ? 10 : 16
  for (let i = 0; i <= steps; i++) {
    const t = -1 + (2 * i) / steps
    // Race wheels come to a point at the centre line; urban wheels are round and full.
    prof.push(new THREE.Vector2(urban ? R - 0.0068 * Math.abs(t) ** 2.6 : R - 0.011 * Math.abs(t) ** 1.7, t * hw))
  }
  prof.push(new THREE.Vector2(hubR, hw))
  // Urban wheels are smaller, so fewer segments read just as round.
  const segs = urban ? (lite ? 24 : 36) : lite ? 28 : 44
  const tyreG = new THREE.LatheGeometry(prof, segs).rotateX(Math.PI / 2)
  // The hub: a thin rim the urethane is poured onto, a bearing in the middle, spokes between.
  const rimG = new THREE.LatheGeometry(
    [
      new THREE.Vector2(hubR - 0.003, -0.0105),
      new THREE.Vector2(hubR + 0.0002, -0.0105),
      new THREE.Vector2(hubR + 0.0002, 0.0105),
      new THREE.Vector2(hubR - 0.003, 0.0105),
      new THREE.Vector2(hubR - 0.003, -0.0105),
    ],
    segs,
  ).rotateX(Math.PI / 2)
  const housingG = new THREE.CylinderGeometry(0.0125, 0.0125, 0.017, lite ? 14 : 24).rotateX(Math.PI / 2)
  const raceG = new THREE.TorusGeometry(0.0098, 0.0013, 4, lite ? 12 : 18)
  const innerG = new THREE.CylinderGeometry(0.0062, 0.0062, 0.0176, lite ? 10 : 16).rotateX(Math.PI / 2)
  const axles = geo.wheelX.map((wx): [number, number, number] => [wx, R, 0])
  const tyresG = mergeAt(tyreG, axles)
  darkParts.unshift(mergeAt(rimG, axles), mergeAt(housingG, axles))
  for (const [x, y] of axles) for (const side of [-1, 1]) metalParts.push(raceG.clone().translate(x, y, side * 0.0086))
  metalParts.push(mergeAt(innerG, axles))
  // Six thin spokes a side, the two sides offset so they read as a lattice.
  const spokeLen = hubR - 0.003 - 0.0125 + 0.002
  const spokeG = new THREE.BoxGeometry(0.0026, spokeLen, 0.004).translate(0, 0.0125 - 0.001 + spokeLen / 2, 0)
  const spokesG = mergeGeometries(
    [-1, 1].flatMap((side) =>
      [0, 1, 2, 3, 4, 5].map((k) =>
        spokeG
          .clone()
          .rotateZ((k * Math.PI) / 3 + (side * Math.PI) / 12)
          .translate(0, 0, side * 0.0052),
      ),
    ),
  )
  for (const g of [tyreG, rimG, housingG, raceG, innerG, spokeG]) g.dispose()
  const tyres = new THREE.Mesh(tyresG, mats.wheel)
  tyres.name = 'tyres'
  tyres.castShadow = true
  group.add(tyres)
  const spokes = axles.map(([x, y, z]) => {
    const sp = new THREE.Mesh(spokesG, mats.frame)
    sp.name = 'spokes'
    sp.position.set(x, y, z)
    group.add(sp)
    return sp
  })

  /* ---------- merged small parts ---------- */
  const fabricG = mergeGeometries(fabricParts)
  // Polished metal: frame edges (non-indexed extrusions) plus the small turned parts.
  const metalG = mergeGeometries([edgesG, ...metalFlat, ...metalParts.map((g) => g.toNonIndexed())])
  const darkG = mergeGeometries(darkParts)
  const laceG = mergeGeometries(laceParts)
  const soleG = mergeGeometries(soleParts)
  const trimG = trimParts.length ? mergeGeometries(trimParts) : undefined
  for (const g of [...fabricParts, ...metalParts, ...metalFlat, ...darkParts, ...laceParts, ...soleParts, ...trimParts, edgesG]) g.dispose()
  // Named so the marking view can tell what a tap landed on (see pins.ts).
  const named = (m: THREE.Mesh, name: string) => Object.assign(m, { name })
  const fabric = named(new THREE.Mesh(fabricG, mats.fabric), 'padding')
  fabric.castShadow = true
  group.add(
    named(new THREE.Mesh(soleG, mats.plastic), 'sole'),
    fabric,
    named(new THREE.Mesh(metalG, mats.bolt), 'metal'),
    named(new THREE.Mesh(darkG, mats.hub), 'dark'),
    named(new THREE.Mesh(laceG, mats.lace), 'laces'),
  )

  if (trimG) {
    group.add(named(new THREE.Mesh(trimG, mats.trim), 'trim'))
    track(trimG)
  }

  track(shell, soleG, frameG, tyresG, spokesG, fabricG, metalG, darkG, laceG)
  return { group, spokes, cuff }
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

function weaveTexture(t: THREE.CanvasTexture, repeat: number): THREE.CanvasTexture {
  t.wrapS = t.wrapT = THREE.RepeatWrapping
  t.repeat.set(repeat, repeat)
  // Fine weaves shimmer into moiré where the shell turns away; anisotropic filtering calms them.
  t.anisotropy = 8
  return t
}

/** A 2×2 twill: diagonal runs of light and dark tows, each shaded along its length. */
function makeTwillTexture([onA, onB, offA, offB]: string[]): THREE.CanvasTexture {
  const n = 64
  const cv = document.createElement('canvas')
  cv.width = cv.height = n
  const g = cv.getContext('2d')!
  const cell = n / 8
  for (let y = 0; y < 8; y++) {
    for (let x = 0; x < 8; x++) {
      const on = ((x + y) >> 1) % 2 === 0
      const grad = g.createLinearGradient(x * cell, y * cell, (x + (on ? 1 : 0)) * cell, (y + (on ? 0 : 1)) * cell)
      grad.addColorStop(0, on ? onA : offA)
      grad.addColorStop(1, on ? onB : offB)
      g.fillStyle = grad
      g.fillRect(x * cell, y * cell, cell, cell)
    }
  }
  const t = new THREE.CanvasTexture(cv)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/**
 * Forged carbon: chopped strands pressed at random angles, so it reads as dark marble with
 * brighter chips rather than a regular weave. Chips wrap at the edges, so the tile repeats.
 */
function makeForgedTexture(): THREE.CanvasTexture {
  const n = 256
  const cv = document.createElement('canvas')
  cv.width = cv.height = n
  const g = cv.getContext('2d')!
  g.fillStyle = '#8a8a8a'
  g.fillRect(0, 0, n, n)
  // A fixed seed: every skate gets the same pattern.
  let seed = 7
  const rnd = () => ((seed = (seed * 16807) % 2147483647) - 1) / 2147483646
  for (let i = 0; i < 260; i++) {
    const x = rnd() * n
    const y = rnd() * n
    // Broad, angular chips of pressed tow, each with its own sheen.
    const len = 18 + rnd() * 40
    const wid = 9 + rnd() * 18
    const a = rnd() * Math.PI
    const v = Math.round(105 + rnd() * 110)
    const skew = (rnd() - 0.5) * wid
    g.fillStyle = `rgb(${v},${v},${v})`
    for (const dx of [-n, 0, n]) {
      for (const dy of [-n, 0, n]) {
        g.save()
        g.translate(x + dx, y + dy)
        g.rotate(a)
        g.beginPath()
        g.moveTo(-len / 2, -wid / 2 + skew * 0.3)
        g.lineTo(len / 2 - skew, -wid / 2)
        g.lineTo(len / 2, wid / 2)
        g.lineTo(-len / 2 + skew, wid / 2 - skew * 0.3)
        g.closePath()
        g.fill()
        g.restore()
      }
    }
  }
  const t = new THREE.CanvasTexture(cv)
  t.colorSpace = THREE.SRGBColorSpace
  return t
}

/**
 * Film thickness for holographic foil (three.js reads the green channel): soft ripples, so the
 * rainbow bands wander across the boot. Whole-number frequencies keep the tile seamless.
 */
function makeHoloTexture(): THREE.DataTexture {
  const n = 128
  const data = new Uint8Array(n * n * 4)
  for (let y = 0; y < n; y++) {
    for (let x = 0; x < n; x++) {
      const u = x / n
      const v = y / n
      const w = Math.sin(2 * Math.PI * (2 * u + 0.45 * Math.sin(2 * Math.PI * (v + 0.3 * Math.sin(2 * Math.PI * u)))))
      const c = Math.round(255 * (0.5 + 0.5 * w))
      data.set([c, c, c, 255], (y * n + x) * 4)
    }
  }
  const t = new THREE.DataTexture(data, n, n)
  t.magFilter = THREE.LinearFilter
  t.minFilter = THREE.LinearMipmapLinearFilter
  t.generateMipmaps = true
  t.needsUpdate = true
  return t
}
