import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import type { BootShape } from './bootShape'
import { sweep } from './meshKit'

/**
 * The parts that make an urban skate read as one: a cuff over the lower shell, hinged on rivets
 * at the ankle, with the liner's padded collar and tongue showing and the two closures (a 45°
 * power strap and a micro-adjust buckle). They are built around the pivot, so the motion lab can
 * swing the whole assembly with the shin, as a real cuff does.
 *
 * Local frame: origin on the pivot axis, x forward, y up, z to the skater's right (mirrored by s).
 */

/** Pivot height above the insole: the ankle joint, which is also where the rivets go. */
export const PIVOT_H = 0.074
/** Pivot position along the boot, as a fraction of its length (under the ankle). */
export const PIVOT_U = 0.19
/** At rest the cuff leans forward about 10°, as urban cuffs do. Radians. */
export const CUFF_LEAN = 0.17
const LEAN = new THREE.Matrix4().makeRotationZ(-CUFF_LEAN)

/** Height of a point on the cuff surface at angle th (0 at the back) as a 0–1 fraction up the cuff. */
export const cuffT = (th: number, hAboveInsole: number) => (hAboveInsole - bottom(th)) / (top(th) - bottom(th))

const RX = 0.06
const RZ = 0.057
const TH = 0.0038
const CX = 0.004
/** How far round the leg the cuff wraps: less at the bottom, where the power strap closes it. */
const OPEN_LO = (128 * Math.PI) / 180
const OPEN_HI = (152 * Math.PI) / 180
const open = (t: number) => OPEN_LO + (OPEN_HI - OPEN_LO) * t ** 0.8

/** Cuff edges, heights above the insole: low wings at the rivets, tallest at the back. */
const bottom = (th: number) => 0.07 - 0.032 * Math.sin(th) ** 2
const top = (th: number) => 0.2 - 0.028 * ((1 - Math.cos(th)) / 2) ** 1.4
/**
 * Radius along the cuff: it tapers from the ankle toward the shin, then the top edge flares out
 * a little; the bottom edge forms a lip over the shell.
 */
const flare = (t: number) => 1 - 0.07 * t + 0.045 * t ** 4 + 0.025 * (1 - t) ** 4

/**
 * A point on the cuff, local to the pivot, at angle th (0 at the back) and fraction t up the cuff.
 * `inset` moves toward the leg (the inner surface). Includes the cuff's forward lean at rest.
 */
export function cuffPoint(th: number, t: number, s: number, inset = 0, out = new THREE.Vector3()) {
  const y = bottom(th) + (top(th) - bottom(th)) * t
  const f = flare(t)
  return out.set(CX - Math.cos(th) * (RX * f - inset), y - PIVOT_H, s * Math.sin(th) * (RZ * f - inset)).applyMatrix4(LEAN)
}
/** The point at a fraction `k` (−1…1) of the way round the cuff at height t. */
const around = (k: number, t: number, s: number, inset = 0, out = new THREE.Vector3()) => cuffPoint(k * open(t), t, s, inset, out)

export interface CuffParts {
  shell: THREE.BufferGeometry
  fabric: THREE.BufferGeometry
  metal: THREE.BufferGeometry
}

export function buildCuff(s: 1 | -1, lite: boolean): CuffParts {
  const NT = lite ? 20 : 34
  const NY = lite ? 6 : 10
  const ks = Array.from({ length: NT + 1 }, (_, i) => -1 + (2 * i) / NT)
  const p = new THREE.Vector3()

  /* ---------- the cuff: outer and inner skins, then crisp rims all round ---------- */
  const skinPos: number[] = []
  const skinIdx: number[] = []
  const grid = (inset: number, flip: boolean) => {
    const base = skinPos.length / 3
    for (let j = 0; j <= NY; j++) for (const k of ks) skinPos.push(...around(k, j / NY, s, inset, p).toArray())
    for (let j = 0; j < NY; j++) {
      for (let i = 0; i < NT; i++) {
        const a = base + j * (NT + 1) + i
        const b = a + 1
        const c = a + NT + 1
        const d = c + 1
        // Outer skin faces out, inner skin faces the leg; mirroring flips both.
        if (flip !== s < 0) skinIdx.push(a, c, b, b, c, d)
        else skinIdx.push(a, b, c, b, d, c)
      }
    }
  }
  grid(0, false)
  grid(TH, true)
  const skin = new THREE.BufferGeometry()
  skin.setAttribute('position', new THREE.Float32BufferAttribute(skinPos, 3))
  skin.setIndex(skinIdx)

  // Rims get their own vertices so the edges stay sharp.
  const rimPos: number[] = []
  const rimIdx: number[] = []
  const strip = (pts: [THREE.Vector3, THREE.Vector3][], flip: boolean) => {
    const base = rimPos.length / 3
    for (const [o, i] of pts) rimPos.push(o.x, o.y, o.z, i.x, i.y, i.z)
    for (let k = 0; k < pts.length - 1; k++) {
      const a = base + k * 2
      if (flip !== s < 0) rimIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2)
      else rimIdx.push(a, a + 2, a + 1, a + 1, a + 2, a + 3)
    }
  }
  const pair = (k: number, t: number): [THREE.Vector3, THREE.Vector3] => [around(k, t, s), around(k, t, s, TH)]
  strip(
    ks.map((k) => pair(k, 1)),
    false,
  )
  strip(
    ks.map((k) => pair(k, 0)),
    true,
  )
  const edge = Array.from({ length: NY + 1 }, (_, j) => j / NY)
  strip(
    edge.map((t) => pair(-1, t)),
    true,
  )
  strip(
    edge.map((t) => pair(1, t)),
    false,
  )
  const rims = new THREE.BufferGeometry()
  rims.setAttribute('position', new THREE.Float32BufferAttribute(rimPos, 3))
  rims.setIndex(rimIdx)
  for (const g of [skin, rims]) {
    g.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((g.attributes.position.count * 2) | 0), 2))
    g.computeVertexNormals()
  }
  // A moulded spine down the back breaks up the rear, as on real cuffs.
  const spineN = lite ? 8 : 14
  const spinePts = Array.from({ length: spineN }, (_, i) => around(0, 0.08 + (0.9 * i) / (spineN - 1), s))
  const back = new THREE.Vector3(-1, 0, 0).applyMatrix4(new THREE.Matrix4().makeRotationZ(-CUFF_LEAN))
  const spine = sweep(
    spinePts.map((q) => q.clone().addScaledVector(back, 0.0012)),
    spinePts.map(() => back),
    spinePts.map((_, i, all) => 0.0022 * Math.min(1, i / 2, (all.length - 1 - i) / 2 + 0.3)),
    spinePts.map(() => 0.0065),
    8,
    3,
  )
  const shell = mergeGeometries([skin, rims, spine])
  skin.dispose()
  rims.dispose()
  spine.dispose()

  const fabric: THREE.BufferGeometry[] = []
  const metal: THREE.BufferGeometry[] = []
  // Outward from the leg axis (which leans with the cuff).
  const axis = new THREE.Vector3(Math.sin(CUFF_LEAN), Math.cos(CUFF_LEAN), 0)
  const radial = (q: THREE.Vector3) => {
    const v = q.clone().sub(new THREE.Vector3(CX, 0, 0).applyMatrix4(LEAN))
    return v.addScaledVector(axis, -v.dot(axis)).normalize()
  }

  /* ---------- pivot rivets: a domed polished cap and a bright ring on a dark washer ---------- */
  {
    const capG = new THREE.SphereGeometry(0.0068, lite ? 12 : 20, lite ? 6 : 10, 0, Math.PI * 2, 0, Math.PI / 2)
    capG.rotateX(Math.PI / 2).scale(1, 1, 0.42)
    const ringG = new THREE.TorusGeometry(0.0084, 0.001, 4, lite ? 12 : 20)
    const washerG = new THREE.CylinderGeometry(0.0102, 0.0102, 0.0012, lite ? 12 : 20).rotateX(Math.PI / 2)
    const tPivot = (PIVOT_H - bottom(Math.PI / 2)) / (top(Math.PI / 2) - bottom(Math.PI / 2))
    for (const side of [-1, 1]) {
      const z = side * RZ * flare(tPivot)
      const cap = capG.clone()
      if (side < 0) cap.scale(1, 1, -1).index!.array.reverse()
      fabric.push(washerG.clone().translate(CX, 0, z + side * 0.0004).applyMatrix4(LEAN))
      metal.push(cap.translate(CX, 0, z + side * 0.0009).applyMatrix4(LEAN), ringG.clone().translate(CX, 0, z + side * 0.001).applyMatrix4(LEAN))
    }
    capG.dispose()
    ringG.dispose()
    washerG.dispose()
  }

  /* ---------- the liner fills the cuff: a sleeve facing inward and a floor ---------- */
  {
    const n = lite ? 16 : 28
    const ny = 4
    const pos: number[] = []
    const idx: number[] = []
    for (let j = 0; j <= ny; j++) {
      for (let i = 0; i <= n; i++) {
        const a = -Math.PI + (2 * Math.PI * i) / n
        // Up to just under the liner collar, following the cuff's sloping top edge.
        const y = -0.03 + (top(a) - PIVOT_H + 0.004 - -0.03) * (j / ny)
        const f = flare(Math.min(1, Math.max(0, (y + PIVOT_H - bottom(a)) / (top(a) - bottom(a)))))
        const q = new THREE.Vector3(CX - Math.cos(a) * (RX * f - TH - 0.002), y, Math.sin(a) * (RZ * f - TH - 0.002)).applyMatrix4(LEAN)
        pos.push(q.x, q.y, q.z)
      }
    }
    for (let j = 0; j < ny; j++) {
      for (let i = 0; i < n; i++) {
        const a = j * (n + 1) + i
        // Wound to face the axis, so it shows from inside the cuff.
        idx.push(a, a + n + 1, a + 1, a + 1, a + n + 1, a + n + 2)
      }
    }
    const sleeve = new THREE.BufferGeometry()
    sleeve.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3))
    sleeve.setAttribute('uv', new THREE.Float32BufferAttribute(new Float32Array((pos.length / 3) * 2), 2))
    sleeve.setIndex(idx)
    sleeve.computeVertexNormals()
    fabric.push(sleeve)
    const floor = new THREE.CircleGeometry(1, n).rotateX(-Math.PI / 2).scale(RX - TH - 0.002, 1, RZ - TH - 0.002)
    fabric.push(floor.translate(CX, 0.03, 0).applyMatrix4(LEAN))
  }

  /* ---------- liner: padded collar standing proud of the cuff, and the tongue ---------- */
  {
    const n = lite ? 22 : 40
    const path: THREE.Vector3[] = []
    const outs: THREE.Vector3[] = []
    const r: number[] = []
    const up: number[] = []
    const reach = (165 * Math.PI) / 180
    const up6 = new THREE.Vector3(0, 0.006, 0).applyMatrix4(LEAN)
    for (let k = 0; k <= n; k++) {
      const th = -reach + (2 * reach * k) / n
      const edgePt = cuffPoint(th, 1, s, 0.006).add(up6)
      path.push(edgePt)
      outs.push(radial(edgePt))
      // Thinner at the front, where it meets the tongue.
      const e = Math.min(1, (reach - Math.abs(th)) / 0.5)
      r.push(0.0085 * (0.6 + 0.4 * e))
      up.push(0.0105 * (0.6 + 0.4 * e))
    }
    fabric.push(sweep(path, outs, r, up, lite ? 8 : 12, 2))

    const tongue = new THREE.CatmullRomCurve3(
      [new THREE.Vector3(0.046, -0.004, 0), new THREE.Vector3(0.05, 0.05, 0), new THREE.Vector3(0.053, 0.1, 0), new THREE.Vector3(0.056, 0.135, 0)].map((q) =>
        q.applyMatrix4(LEAN),
      ),
    ).getPoints(lite ? 10 : 18)
    const fwd = tongue.map((_, i) => {
      const t = new THREE.Vector3().subVectors(tongue[Math.min(tongue.length - 1, i + 1)], tongue[Math.max(0, i - 1)])
      return new THREE.Vector3(t.y, -t.x, 0).normalize()
    })
    const ends = tongue.map((_, i) => Math.min(1, i / 2, (tongue.length - 1 - i) / 2))
    fabric.push(
      sweep(
        tongue,
        fwd,
        ends.map((e) => 0.0052 * (0.6 + 0.4 * e)),
        ends.map((e) => 0.023 * (0.8 + 0.2 * e)),
        lite ? 10 : 16,
        3.2,
      ),
    )
  }

  /* ---------- closures: a 45° power strap over the ankle, a micro-adjust buckle on top ---------- */
  const strap = (ctrl: THREE.Vector3[], half: number, thick: number) => {
    const path = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal').getSpacedPoints(lite ? 14 : 28)
    const fwd = new THREE.Vector3(1, 0.35, 0).normalize().applyMatrix4(LEAN)
    const outs = path.map((q) => (radial(q).dot(fwd) > 0.75 ? fwd.clone() : radial(q)))
    const lifted = path.map((q, i) => q.clone().addScaledVector(outs[i], thick))
    fabric.push(
      sweep(
        lifted,
        outs,
        path.map(() => thick),
        path.map(() => half),
        8,
        6,
      ),
    )
    return { lifted, outs }
  }
  const onCuff = (deg: number, hAboveInsole: number, off: number) => {
    const th = (deg * Math.PI) / 180
    const t = (hAboveInsole - bottom(th)) / (top(th) - bottom(th))
    const q = cuffPoint(th, t, s)
    return q.addScaledVector(radial(q), off)
  }
  // Buckle: a black body with a polished lever, aligned with the strap where it ends.
  const buckle = (lifted: THREE.Vector3[], outs: THREE.Vector3[], size: [number, number, number]) => {
    const end = lifted[lifted.length - 1]
    const t = new THREE.Vector3().subVectors(end, lifted[lifted.length - 3]).normalize()
    const n = outs[outs.length - 1].clone().addScaledVector(t, -outs[outs.length - 1].dot(t)).normalize()
    const b = new THREE.Vector3().crossVectors(t, n)
    const basis = new THREE.Matrix4().makeBasis(t, n, b)
    const body = new THREE.BoxGeometry(...size).applyMatrix4(basis)
    body.translate(end.x + n.x * 0.003 - t.x * 0.008, end.y + n.y * 0.003 - t.y * 0.008, end.z + n.z * 0.003 - t.z * 0.008)
    const lever = new THREE.BoxGeometry(size[0] * 0.8, 0.0024, size[2] * 0.55).applyMatrix4(basis)
    lever.translate(end.x + n.x * 0.0064 - t.x * 0.007, end.y + n.y * 0.0064 - t.y * 0.007, end.z + n.z * 0.0064 - t.z * 0.007)
    fabric.push(body)
    metal.push(lever)
  }
  {
    const lo = PIVOT_H - 0.004
    const { lifted, outs } = strap(
      [
        onCuff(-112, lo, 0.0015),
        onCuff(-140, lo + 0.018, 0.0015),
        new THREE.Vector3(0.066, 0.032, 0).applyMatrix4(LEAN),
        onCuff(140, lo + 0.018, 0.0015),
        onCuff(112, lo, 0.0015),
      ],
      0.011,
      0.0014,
    )
    buckle(lifted, outs, [0.026, 0.006, 0.017])
  }
  {
    const h = 0.17
    const { lifted, outs } = strap(
      [onCuff(-150, h, 0.0012), new THREE.Vector3(0.063, h - PIVOT_H, 0).applyMatrix4(LEAN), onCuff(130, h, 0.0012)],
      0.0062,
      0.0012,
    )
    buckle(lifted, outs, [0.024, 0.007, 0.014])
  }

  return { shell, fabric: mergeGeometries(fabric), metal: mergeGeometries(metal) }
}

/**
 * Static shell details for an urban boot, in skate coordinates: a moulded toe bumper and a raised
 * line along each sidewall. `at` and `normalAt` map shell coordinates to the skate.
 */
export function urbanShellTrim(
  shape: BootShape,
  at: (u: number, side: number, phi: number) => THREE.Vector3,
  normalAt: (u: number, side: number, phi: number) => THREE.Vector3,
  tip: THREE.Vector3,
  lite: boolean,
): THREE.BufferGeometry[] {
  const parts: THREE.BufferGeometry[] = []
  // Toe bumper: a band around the toe just above the sole.
  {
    const n = lite ? 8 : 14
    const side = (sd: number) =>
      Array.from({ length: n + 1 }, (_, i) => {
        const u = 0.73 + (0.975 - 0.73) * (i / n)
        const phi = shape.wallPhi(u, sd, Math.min(0.012, shape.crown(u) * 0.45))
        return at(u, sd, phi).addScaledVector(normalAt(u, sd, phi), 0.0012)
      })
    const ctrl = [...side(1), tip, ...side(-1).reverse()]
    const path = new THREE.CatmullRomCurve3(ctrl, false, 'centripetal').getSpacedPoints(lite ? 24 : 44)
    const centre = new THREE.Vector3(path.reduce((a, q) => a + q.x, 0) / path.length - 0.03, 0, 0)
    centre.z = path.reduce((a, q) => a + q.z, 0) / path.length
    const outs = path.map((q, i) => {
      const t = new THREE.Vector3().subVectors(path[Math.min(path.length - 1, i + 1)], path[Math.max(0, i - 1)])
      const o = new THREE.Vector3(-t.z, 0, t.x).normalize()
      if (o.x * (q.x - centre.x) + o.z * (q.z - centre.z) < 0) o.negate()
      return o
    })
    parts.push(
      sweep(
        path,
        outs,
        path.map(() => 0.0018),
        path.map(() => 0.0075),
        6,
        4,
      ),
    )
  }
  // A moulded line along each sidewall.
  for (const sd of [-1, 1]) {
    const n = lite ? 14 : 24
    const pts: THREE.Vector3[] = []
    const ns: THREE.Vector3[] = []
    for (let i = 0; i <= n; i++) {
      const u = 0.1 + (0.68 - 0.1) * (i / n)
      const phi = shape.wallPhi(u, sd, 0.034)
      const nrm = normalAt(u, sd, phi)
      pts.push(at(u, sd, phi).addScaledVector(nrm, 0.0004))
      ns.push(nrm)
    }
    parts.push(
      sweep(
        pts,
        ns,
        pts.map(() => 0.0009),
        pts.map(() => 0.0012),
        6,
        2,
      ),
    )
  }
  return parts
}
