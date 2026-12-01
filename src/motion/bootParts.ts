import * as THREE from 'three'
import { mergeGeometries } from 'three/addons/utils/BufferGeometryUtils.js'
import { PHI_COLLAR, U_TIP, type BootShape } from './bootShape'

/**
 * Parts laid over the shell: a plastic ankle cuff, a rubber toe cap, a lace cover. Each is a thin
 * plate that follows the shell surface between two lines of constant φ, standing off it by a gap.
 */

export interface OverlaySpec {
  u0: number
  u1: number
  /** φ of the lower and upper edge at u, on one side. */
  lo: (u: number, side: number) => number
  hi: (u: number, side: number) => number
  /** Gap between the shell and the plate's inner face, metres, at (u, φ). */
  gap: (u: number, phi: number) => number
  thick: number
  rows: number
  cols: number
  /**
   * Row spacing, mapping 0–1 to 0–1: rows bunch where the surface turns fastest, round the heel
   * or the toe tip, so the facets there stay small. Even when left out.
   */
  spacing?: (t: number) => number
}

/** Rows bunched toward u0 (round the heel) or toward u1 (into the toe tip). */
export const BUNCH_START = (t: number) => 1 - Math.cos((t * Math.PI) / 2)
export const BUNCH_END = (t: number) => Math.sin((t * Math.PI) / 2)

/** Maps a shell point (u, side, φ) to skate coordinates. */
export type ShellPoint = (u: number, side: number, phi: number) => THREE.Vector3

/**
 * Builds the plate on both sides of the boot as one indexed geometry: outer face, inner face and
 * the four edge walls, each with its own vertices so the edges stay crisp.
 */
export function overlay(at: ShellPoint, spec: OverlaySpec, inside: (u: number, p: THREE.Vector3) => THREE.Vector3): THREE.BufferGeometry {
  const { u0, u1, rows, cols, thick } = spec
  const parts: THREE.BufferGeometry[] = []
  for (const side of [-1, 1]) {
    const inner: THREE.Vector3[][] = []
    const outer: THREE.Vector3[][] = []
    const nrm: THREE.Vector3[][] = []
    for (let i = 0; i <= rows; i++) {
      const u = u0 + (u1 - u0) * (spec.spacing ?? ((t: number) => t))(i / rows)
      const lo = spec.lo(u, side)
      const hi = spec.hi(u, side)
      const rin: THREE.Vector3[] = []
      const rout: THREE.Vector3[] = []
      const rn: THREE.Vector3[] = []
      for (let j = 0; j <= cols; j++) {
        const phi = lo + ((hi - lo) * j) / cols
        const p = at(u, side, phi)
        const n = surfaceNormal(at, u, side, phi, p, inside(u, p))
        const g = spec.gap(u, phi)
        rin.push(p.clone().addScaledVector(n, g))
        rout.push(p.clone().addScaledVector(n, g + thick))
        rn.push(n)
      }
      inner.push(rin)
      outer.push(rout)
      nrm.push(rn)
    }
    parts.push(grid(outer, nrm, 1), grid(inner, nrm, -1))
    // Edge walls: along each border of the grid, outer to inner, facing away from the plate.
    const border = (pick: (i: number) => [number, number], n: number, away: (i: number) => THREE.Vector3) => {
      const a: THREE.Vector3[] = []
      const b: THREE.Vector3[] = []
      const w: THREE.Vector3[] = []
      for (let k = 0; k <= n; k++) {
        const [i, j] = pick(k)
        a.push(outer[i][j])
        b.push(inner[i][j])
        w.push(away(k))
      }
      parts.push(grid([a, b], w, 1, true))
    }
    const dirRow = (i: number, j: number, di: number, dj: number) =>
      outer[i][j]
        .clone()
        .sub(outer[i + di][j + dj])
        .normalize()
    border(
      (k) => [0, k],
      cols,
      (k) => dirRow(0, k, 1, 0),
    )
    border(
      (k) => [rows, k],
      cols,
      (k) => dirRow(rows, k, -1, 0),
    )
    border(
      (k) => [k, 0],
      rows,
      (k) => dirRow(k, 0, 0, 1),
    )
    border(
      (k) => [k, cols],
      rows,
      (k) => dirRow(k, cols, 0, -1),
    )
  }
  const g = mergeGeometries(parts)
  for (const p of parts) p.dispose()
  return g
}

/** Outward normal from finite differences along u and φ, turned away from a point inside the boot. */
function surfaceNormal(at: ShellPoint, u: number, side: number, phi: number, p: THREE.Vector3, inside: THREE.Vector3) {
  const e = 0.004
  const ua = Math.max(0.0005, u - e)
  const ub = Math.min(U_TIP - 0.0005, u + e)
  const du = at(ub, side, phi).sub(at(ua, side, phi))
  const dp = at(u, side, Math.min(1, phi + e)).sub(at(u, side, Math.max(0, phi - e)))
  const n = new THREE.Vector3().crossVectors(du, dp)
  if (n.lengthSq() < 1e-14) n.subVectors(p, inside)
  n.normalize()
  if (n.dot(p.clone().sub(inside)) < 0) n.negate()
  return n
}

/**
 * An indexed grid through rows of points, wound to face `face` times the given directions. With
 * `strip` the grid is two rows wide (an edge wall) and is oriented by those directions directly.
 */
function grid(pts: THREE.Vector3[][], dirs: THREE.Vector3[][] | THREE.Vector3[], face: 1 | -1, strip = false): THREE.BufferGeometry {
  const R = pts.length
  const C = pts[0].length
  const pos = new Float32Array(R * C * 3)
  const uv = new Float32Array(R * C * 2)
  pts.forEach((row, i) =>
    row.forEach((p, j) => {
      p.toArray(pos, (i * C + j) * 3)
      uv[(i * C + j) * 2] = j / (C - 1)
      uv[(i * C + j) * 2 + 1] = i / (R - 1)
    }),
  )
  const idx: number[] = []
  for (let i = 0; i < R - 1; i++) {
    for (let j = 0; j < C - 1; j++) {
      const a = i * C + j
      idx.push(a, a + C, a + 1, a + 1, a + C, a + C + 1)
    }
  }
  // Orient by the first quad that isn't degenerate.
  const want = new THREE.Vector3()
  const got = new THREE.Vector3()
  const t = new THREE.Triangle()
  let sign = 0
  for (let q = 0; q < idx.length && !sign; q += 3) {
    const [a, b, c] = [idx[q], idx[q + 1], idx[q + 2]]
    t.set(pts[Math.floor(a / C)][a % C], pts[Math.floor(b / C)][b % C], pts[Math.floor(c / C)][c % C])
    if (t.getArea() < 1e-12) continue
    t.getNormal(got)
    const j = a % C
    if (strip) want.copy((dirs as THREE.Vector3[])[j])
    else want.copy((dirs as THREE.Vector3[][])[Math.floor(a / C)][j]).multiplyScalar(face)
    sign = got.dot(want) < 0 ? -1 : 1
  }
  if (sign < 0) for (let q = 0; q < idx.length; q += 3) [idx[q + 1], idx[q + 2]] = [idx[q + 2], idx[q + 1]]
  const g = new THREE.BufferGeometry()
  g.setAttribute('position', new THREE.BufferAttribute(pos, 3))
  g.setAttribute('uv', new THREE.BufferAttribute(uv, 2))
  g.setIndex(idx)
  g.computeVertexNormals()
  return g
}

/** φ on the wall at height h above the insole, allowed past the collar line up to the centre line. */
export function phiAtHeight(shape: BootShape, u: number, side: number, h: number): number {
  const top = shape.point(u, side, 1).y
  if (h >= top) return 1
  const wall = shape.wallPhi(u, side, h)
  // Below the collar line wallPhi is exact; above it (the toe box) find φ by bisection.
  if (wall < PHI_COLLAR - 1e-6) return wall
  let lo = PHI_COLLAR
  let hi = 1
  for (let k = 0; k < 20; k++) {
    const m = (lo + hi) / 2
    if (shape.point(u, side, m).y < h) lo = m
    else hi = m
  }
  return lo
}
