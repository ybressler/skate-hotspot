/**
 * Foot, boot and frame geometry, in millimetres.
 *
 * Anatomical coordinates are used everywhere in the domain layer:
 *   u = distance forward from the back of the heel (mm)
 *   v = sideways offset from the foot's long axis (mm), + = lateral (pinky side)
 *   h = height above the insole (mm)
 *
 * The long axis runs from the centre of the heel to the tip of the 2nd toe,
 * which is the reference line skate fitters align frames and blades to.
 * Screen transforms (and mirroring for the left foot) live in the drawing layer.
 */

export type Pt = readonly [number, number];

/**
 * Right-foot outline as fractions of foot length (u) and ball width (v).
 * Proportions follow standard foot anthropometry: heel ≈ 65% of ball width,
 * 1st metatarsal head at ≈73% of length, 5th at ≈64%.
 */
const FOOT_OUTLINE: Pt[] = [
  [0.0, 0.0],
  [0.016, 0.17],
  [0.06, 0.285],
  [0.13, 0.325],
  [0.25, 0.345],
  [0.38, 0.375],
  [0.45, 0.41],
  [0.55, 0.455],
  [0.64, 0.5],
  [0.72, 0.48],
  [0.785, 0.43],
  [0.825, 0.37],
  [0.872, 0.305],
  [0.905, 0.24],
  [0.94, 0.155],
  [0.966, 0.075],
  [0.985, -0.015],
  [0.996, -0.13],
  [1.0, -0.235],
  [0.986, -0.335],
  [0.952, -0.415],
  [0.86, -0.47],
  [0.73, -0.5],
  [0.6, -0.455],
  [0.45, -0.38],
  [0.36, -0.35],
  [0.25, -0.31],
  [0.13, -0.32],
  [0.06, -0.28],
  [0.016, -0.17],
]

/** Boot last (inside of the shell) — the foot outline smoothed across the toes. */
const LAST_OUTLINE: Pt[] = [
  [0.0, 0.0],
  [0.016, 0.18],
  [0.06, 0.3],
  [0.13, 0.345],
  [0.25, 0.37],
  [0.4, 0.405],
  [0.55, 0.465],
  [0.64, 0.5],
  [0.74, 0.475],
  [0.83, 0.39],
  [0.9, 0.275],
  [0.955, 0.13],
  [0.988, -0.04],
  [1.0, -0.2],
  [0.99, -0.33],
  [0.95, -0.43],
  [0.86, -0.49],
  [0.73, -0.51],
  [0.6, -0.465],
  [0.45, -0.395],
  [0.3, -0.34],
  [0.13, -0.34],
  [0.06, -0.3],
  [0.016, -0.18],
]

export function footOutline(lengthMm: number, widthMm: number): Pt[] {
  return FOOT_OUTLINE.map(([u, v]) => [u * lengthMm, v * widthMm] as const)
}

export function lastOutline(lengthMm: number, widthMm: number): Pt[] {
  return LAST_OUTLINE.map(([u, v]) => [u * lengthMm, v * widthMm] as const)
}

/** Offsets a closed outline outward by `d` mm along vertex normals (good enough for smooth outlines). */
export function offsetOutline(points: Pt[], d: number): Pt[] {
  const n = points.length
  return points.map((p, i) => {
    const prev = points[(i - 1 + n) % n]
    const next = points[(i + 1) % n]
    const tx = next[0] - prev[0]
    const ty = next[1] - prev[1]
    const len = Math.hypot(tx, ty) || 1
    // Outline winds heel → lateral → toe → medial, so the outward normal is (ty, -tx).
    return [p[0] + (ty / len) * d, p[1] - (tx / len) * d] as const
  })
}

/** Closed Catmull–Rom spline through the points, emitted as an SVG cubic Bézier path. */
export function smoothClosedPath(points: Pt[], map: (p: Pt) => Pt = (p) => p): string {
  const pts = points.map(map)
  const n = pts.length
  if (n < 3) return ''
  let d = `M${f(pts[0][0])},${f(pts[0][1])}`
  for (let i = 0; i < n; i++) {
    const p0 = pts[(i - 1 + n) % n]
    const p1 = pts[i]
    const p2 = pts[(i + 1) % n]
    const p3 = pts[(i + 2) % n]
    const c1x = p1[0] + (p2[0] - p0[0]) / 6
    const c1y = p1[1] + (p2[1] - p0[1]) / 6
    const c2x = p2[0] - (p3[0] - p1[0]) / 6
    const c2y = p2[1] - (p3[1] - p1[1]) / 6
    d += `C${f(c1x)},${f(c1y)} ${f(c2x)},${f(c2y)} ${f(p2[0])},${f(p2[1])}`
  }
  return d + 'Z'
}

/** Open Catmull–Rom spline (end points duplicated). */
export function smoothOpenPath(points: Pt[], map: (p: Pt) => Pt = (p) => p): string {
  const pts = points.map(map)
  const n = pts.length
  if (n < 2) return ''
  let d = `M${f(pts[0][0])},${f(pts[0][1])}`
  for (let i = 0; i < n - 1; i++) {
    const p0 = pts[Math.max(i - 1, 0)]
    const p1 = pts[i]
    const p2 = pts[i + 1]
    const p3 = pts[Math.min(i + 2, n - 1)]
    const c1x = p1[0] + (p2[0] - p0[0]) / 6
    const c1y = p1[1] + (p2[1] - p0[1]) / 6
    const c2x = p2[0] - (p3[0] - p1[0]) / 6
    const c2y = p2[1] - (p3[1] - p1[1]) / 6
    d += `C${f(c1x)},${f(c1y)} ${f(c2x)},${f(c2y)} ${f(p2[0])},${f(p2[1])}`
  }
  return d
}

export function f(n: number): string {
  return (Math.round(n * 10) / 10).toString()
}

/** Width of an outline (max v − min v) inside a band of u, used for overlap checks. */
export function widthAt(points: Pt[], u: number): { medial: number; lateral: number } {
  // Intersect every edge with the vertical line at u.
  let medial = Infinity
  let lateral = -Infinity
  const n = points.length
  for (let i = 0; i < n; i++) {
    const a = points[i]
    const b = points[(i + 1) % n]
    if ((a[0] - u) * (b[0] - u) > 0 || a[0] === b[0]) continue
    const t = (u - a[0]) / (b[0] - a[0])
    const v = a[1] + t * (b[1] - a[1])
    medial = Math.min(medial, v)
    lateral = Math.max(lateral, v)
  }
  return { medial, lateral }
}

/* ------------------------------------------------------------------ */
/* Skeleton landmarks (fractions of length, width) for the plan view. */
/* ------------------------------------------------------------------ */

export interface Landmark {
  u: number
  v: number
}

export const LANDMARKS = {
  heelCentre: { u: 0.13, v: 0.0 },
  medMalleolus: { u: 0.185, v: -0.3 },
  latMalleolus: { u: 0.15, v: 0.31 },
  navicular: { u: 0.37, v: -0.3 },
  met5Base: { u: 0.45, v: 0.39 },
  met1Head: { u: 0.725, v: -0.4 },
  met5Head: { u: 0.64, v: 0.4 },
  toe2Tip: { u: 0.985, v: 0.0 },
} satisfies Record<string, Landmark>

/** Metatarsal shafts and toe rays (base → head → toe tip), fractions of L and W. */
export const RAYS: { base: Pt; head: Pt; tip: Pt; headR: number }[] = [
  { base: [0.43, -0.22], head: [0.725, -0.38], tip: [0.975, -0.25], headR: 0.085 },
  { base: [0.44, -0.09], head: [0.75, -0.16], tip: [0.965, -0.02], headR: 0.06 },
  { base: [0.43, 0.03], head: [0.73, 0.04], tip: [0.935, 0.14], headR: 0.055 },
  { base: [0.43, 0.15], head: [0.7, 0.21], tip: [0.88, 0.27], headR: 0.05 },
  { base: [0.45, 0.3], head: [0.645, 0.37], tip: [0.81, 0.36], headR: 0.05 },
]
