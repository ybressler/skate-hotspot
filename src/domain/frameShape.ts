import type { Pt } from './geometry'

/**
 * Side profile of a speed-skate frame rail, shared by the 2D drawing and the 3D model.
 *
 * Coordinates: x along the frame, y up from the ground, in any one unit (mm or m).
 * The rail arches highest under the boot and drops toward the ends, wraps a round
 * boss around each axle, scallops up between the wheels, and is lightened by a
 * truss of triangular windows (the drawing) or one long rounded slot per bay (the 3D
 * model), like current aluminium race frames.
 */
export interface FrameOutline {
  outer: Pt[]
  holes: Pt[][]
  /** Axle centres. */
  axles: Pt[]
  /** Boss radius around each axle. */
  boss: number
  /** Height of the top edge at x, between the first and last axle. */
  topAt: (x: number) => number
}

export function frameOutline(axleX: number[], wheelR: number, top: number, windows: 'truss' | 'slots' = 'truss'): FrameOutline {
  const r = wheelR
  const first = axleX[0]
  const last = axleX[axleX.length - 1]
  const boss = r * 0.24
  const mid = (first + last) / 2
  const half = (last - first) / 2 + boss
  const sag = r * 0.26
  const topY = (x: number) => top - sag * ((x - mid) / half) ** 2
  // Between two axles the lower edge arches up toward the frame. The slotted 3D plate runs
  // nearly straight at axle height instead, covering the top of each wheel.
  const rise = windows === 'slots' ? r * 0.12 : r * 0.36
  const archY =
    windows === 'slots'
      ? (x: number, a: number, b: number) => r + rise * Math.sin((Math.PI * (x - a)) / (b - a)) ** 1.4
      : (x: number, a: number, b: number) => r + boss * 0.35 + rise * Math.sin((Math.PI * (x - a)) / (b - a)) ** 1.2

  const outer: Pt[] = []
  // Top edge from the first axle to the last.
  const N = 28
  for (let i = 0; i <= N; i++) {
    const x = first + ((last - first) * i) / N
    outer.push([x, topY(x)])
  }
  // Right end: a rounded corner, then straight down onto the end boss.
  const cr = boss
  for (let i = 1; i <= 6; i++) {
    const a = (Math.PI / 2) * (1 - i / 6)
    outer.push([last + cr * Math.cos(a), topY(last) - cr + cr * Math.sin(a)])
  }
  // Lower edge, right to left: under each boss, then arch up between wheels.
  for (let w = axleX.length - 1; w >= 0; w--) {
    const cx = axleX[w]
    for (let i = 0; i <= 8; i++) {
      const a = (-Math.PI * i) / 8
      outer.push([cx + boss * Math.cos(a), r + boss * Math.sin(a)])
    }
    if (w > 0) {
      const a = axleX[w - 1] + boss
      const b = cx - boss
      for (let i = 1; i < 10; i++) {
        const x = b - ((b - a) * i) / 10
        outer.push([x, archY(x, a, b)])
      }
    }
  }
  // Left end: straight up from the first boss, then a rounded corner into the top edge.
  for (let i = 0; i < 6; i++) {
    const a = Math.PI - (Math.PI / 2) * (i / 6)
    outer.push([first + cr * Math.cos(a), topY(first) - cr + cr * Math.sin(a)])
  }

  const holes: Pt[][] = []
  if (windows === 'slots') {
    // One rounded slot per bay, hugging the arch below and the top edge above.
    for (let w = 0; w < axleX.length - 1; w++) {
      const a = axleX[w] + boss + r * 0.14
      const b = axleX[w + 1] - boss - r * 0.14
      const lo = (x: number) => archY(x, axleX[w] + boss, axleX[w + 1] - boss) + r * 0.2
      const hi = (x: number) => topY(x) - r * 0.18
      if (hi((a + b) / 2) - lo((a + b) / 2) < r * 0.2) continue
      const slot: Pt[] = []
      const n = 28
      const se = (t: number) => Math.sign(t) * Math.abs(t) ** (2 / 3.4)
      for (let i = 0; i < n; i++) {
        const t = (2 * Math.PI * i) / n
        const x = (a + b) / 2 + ((b - a) / 2) * se(Math.cos(t))
        const yl = lo(x)
        const yh = hi(x)
        slot.push([x, (yl + yh) / 2 + ((yh - yl) / 2) * se(Math.sin(t))])
      }
      holes.push(slot)
    }
    return { outer, holes, axles: axleX.map((x) => [x, r] as const), boss, topAt: topY }
  }

  // Truss windows: two triangles per bay, split by a diagonal rib.
  const rib = r * 0.13
  for (let w = 0; w < axleX.length - 1; w++) {
    const a = axleX[w] + boss + r * 0.1
    const b = axleX[w + 1] - boss - r * 0.1
    const lo = (x: number) => archY(x, axleX[w] + boss, axleX[w + 1] - boss) + r * 0.13
    const hi = (x: number) => topY(x) - r * 0.15
    if (hi(a) - lo(a) < r * 0.2) continue
    holes.push([
      [a, lo(a)],
      [b - rib, lo(b - rib)],
      [a, hi(a) - rib * 0.8],
    ])
    holes.push([
      [b, hi(b)],
      [a + rib, hi(a + rib)],
      [b, lo(b) + rib * 0.8],
    ])
  }

  return { outer, holes, axles: axleX.map((x) => [x, r] as const), boss, topAt: topY }
}
