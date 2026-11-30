import type { Pt } from './geometry'

/**
 * Side profile of a machined speed-skate frame plate, shared by the 2D drawing and the 3D model.
 *
 * Coordinates: x along the frame, y up from the ground, in any one unit (mm or m). Every
 * dimension scales with the wheel radius, so the drawing (mm) and the 3D model (m) agree.
 *
 * Race plates are low-slung: the top edge sits a little below the boot except at two short mount
 * towers that rise to the sole. The ends taper into rounded noses just past the first and last
 * axle, the underside wraps a boss around each axle and arches up between the wheels, and each
 * bay between axles is lightened by three radiused triangular pockets forming a Warren truss.
 *
 * Three-wheel race plates space the wheels well apart, so they are bridges instead (see
 * `bridgeOutline`).
 *
 * Urban plates are short, flat-topped (the boot sits on a flat mounting block) and mostly solid,
 * with bigger bosses and one large rounded cut-out per bay.
 */
export interface FrameOutline {
  outer: Pt[]
  holes: Pt[][]
  /** Axle centres. */
  axles: Pt[]
  /** Boss radius around each axle. */
  boss: number
  /** Height of the top edge at x, towers and noses included. */
  topAt: (x: number) => number
}

const smooth = (t: number) => t * t * (3 - 2 * t)

/**
 * @param top height of the boot's sole: the towers rise to it.
 * @param mounts x of the boot's mounting bolts; without them the top edge stays at `top`.
 */
export function frameOutline(
  axleX: number[],
  wheelR: number,
  top: number,
  mounts: number[] = [],
  style: 'race' | 'urban' = 'race',
): FrameOutline {
  const urban = style === 'urban'
  const r = wheelR
  if (!urban && axleX.length > 1 && axleX[1] - axleX[0] - 2 * r > r * 0.3) return bridgeOutline(axleX, r, top, mounts)
  const first = axleX[0]
  const last = axleX[axleX.length - 1]
  const boss = r * (urban ? 0.33 : 0.27)
  const mid = (first + last) / 2
  const half = (last - first) / 2 + boss
  const sag = urban ? 0 : r * 0.2

  // Towers: short plateaus under the mounting bolts, ramping down into the lower top edge.
  const towerH = mounts.length && !urban ? r * 0.16 : 0
  const towerHalf = r * 0.3
  const towerRamp = r * 0.3
  const plateau = (x: number) => {
    let k = 0
    for (const m of mounts) {
      const d = Math.abs(x - m) - towerHalf
      k = Math.max(k, d <= 0 ? 1 : d >= towerRamp ? 0 : smooth(1 - d / towerRamp))
    }
    return k
  }
  const base = (x: number) => top - sag * ((x - mid) / half) ** 2 - towerH
  const crest = (x: number) => base(x) + (top - base(x)) * plateau(x)
  // Noses: the top edge rolls down to the outer side of each end boss.
  const nose = r * (urban ? 0.5 : 0.42)
  const upper = (x: number) => {
    const e = x > mid ? x - (last - nose) : first + nose - x
    if (e <= 0) return crest(x)
    const x0 = x > mid ? last - nose : first + nose
    const q = Math.min(1, e / (nose + boss))
    return r + (crest(x0) - r) * Math.sqrt(1 - q * q)
  }
  // Underside: a boss under each axle, then an arch up to the next. The arch starts vertical,
  // so it meets the boss without a step.
  const rise = r * (urban ? 0.2 : 0.36)
  const lower = (x: number) => {
    for (const ax of axleX) if (Math.abs(x - ax) <= boss) return r - Math.sqrt(boss * boss - (x - ax) ** 2)
    for (let i = 0; i < axleX.length - 1; i++) {
      const a = axleX[i] + boss
      const b = axleX[i + 1] - boss
      if (x > a && x < b) return r + rise * Math.sin((Math.PI * (x - a)) / (b - a)) ** 0.55
    }
    return r
  }

  const outer: Pt[] = []
  // Top edge, left nose to right nose: bunched toward the ends, where it turns fastest.
  const x0 = first - boss
  const x1 = last + boss
  const N = 64
  for (let i = 0; i <= N; i++) {
    const s = (1 - Math.cos((Math.PI * i) / N)) / 2
    const x = x0 + (x1 - x0) * s
    outer.push([x, upper(x)])
  }
  // Underside, right to left: under each boss, then the arch back to the previous one.
  for (let w = axleX.length - 1; w >= 0; w--) {
    const cx = axleX[w]
    for (let i = 1; i < 12; i++) {
      const a = (-Math.PI * i) / 12
      outer.push([cx + boss * Math.cos(a), r + boss * Math.sin(a)])
    }
    if (w > 0) {
      const a = axleX[w - 1] + boss
      const b = cx - boss
      for (let i = 0; i <= 14; i++) {
        const t = 1 - i / 14
        const x = a + (b - a) * t
        outer.push([x, lower(x)])
      }
    }
  }

  const holes: Pt[][] = []
  if (urban) {
    // One big rounded cut-out per bay, between the bosses and below a solid top band.
    for (let w = 0; w < axleX.length - 1; w++) {
      const a = axleX[w] + boss + r * 0.16
      const b = axleX[w + 1] - boss - r * 0.16
      const lo = (x: number) => lower(x) + r * 0.2
      const hi = top - r * 0.24
      if (hi - lo((a + b) / 2) < r * 0.3) continue
      const se = (t: number) => Math.sign(t) * Math.abs(t) ** (2 / 3)
      holes.push(
        Array.from({ length: 28 }, (_, i) => {
          const t = (2 * Math.PI * i) / 28
          const x = (a + b) / 2 + ((b - a) / 2) * se(Math.cos(t))
          const yl = lo(x)
          return [x, (yl + hi) / 2 + ((hi - yl) / 2) * se(Math.sin(t))] as const
        }),
      )
    }
    return { outer, holes, axles: axleX.map((x) => [x, r] as const), boss, topAt: upper }
  }

  // Warren truss: per bay, a right triangle against each post and an upright one between,
  // separated by diagonal ribs; every corner radiused like a machined pocket.
  const chordTop = r * 0.14
  const chordBottom = r * 0.13
  const post = r * 0.12
  const rib = r * 0.1
  const radius = r * 0.05
  for (let w = 0; w < axleX.length - 1; w++) {
    const a = axleX[w] + boss + post
    const b = axleX[w + 1] - boss - post
    const m = (a + b) / 2
    // The top chord ignores the towers, so there is more metal, not less, under each mount.
    const hi = (x: number) => Math.min(upper(x), base(x)) - chordTop
    const lo = (x: number) => lower(x) + chordBottom
    if (hi(m) - lo(m) < r * 0.2) continue
    // Diagonal rib centre lines: from the bottom corners up to the top middle.
    const s1 = (hi(m) - lo(a)) / (m - a)
    const s2 = (lo(b) - hi(m)) / (b - m)
    const d = rib / Math.sin(Math.atan(Math.abs(s1)))
    const along = (x0: number, y0: number, s: number) => (x: number) => y0 + s * (x - x0)
    const d1L = along(a - d / 2, lo(a), s1)
    const d1R = along(a + d / 2, lo(a), s1)
    const d2L = along(b - d / 2, lo(b), s2)
    const d2R = along(b + d / 2, lo(b), s2)
    const samples = (from: number, to: number, f: (x: number) => number, n: number): Pt[] =>
      Array.from({ length: n + 1 }, (_, i) => {
        const x = from + ((to - from) * i) / n
        return [x, f(x)] as const
      })
    // Where a rib edge meets a chord.
    const meet = (f: (x: number) => number, g: (x: number) => number, from: number, to: number) => {
      let lo2 = from
      let hi2 = to
      const sgn = Math.sign(f(from) - g(from))
      for (let i = 0; i < 30; i++) {
        const x = (lo2 + hi2) / 2
        if (Math.sign(f(x) - g(x)) === sgn) lo2 = x
        else hi2 = x
      }
      return (lo2 + hi2) / 2
    }
    const xTopL = meet(d1L, hi, a, m)
    const xTopR = meet(d2R, hi, m, b)
    const xBotL = meet(d1R, lo, a, m)
    const xBotR = meet(d2L, lo, m, b)
    // Apex of the middle pocket: the two inner rib edges cross.
    const xApex = (lo(b) - s2 * (b - d / 2) - lo(a) + s1 * (a + d / 2)) / (s1 - s2)
    const yApex = d1R(xApex)
    holes.push(fillet([[a, d1L(a)], ...samples(a, xTopL, hi, 4)], radius))
    holes.push(fillet([...samples(xBotR, xBotL, lo, 8), [xApex, yApex]], radius))
    holes.push(fillet([[b, d2R(b)], ...samples(b, xTopR, hi, 4)], radius))
  }

  return { outer, holes, axles: axleX.map((x) => [x, r] as const), boss, topAt: upper }
}

/**
 * A race plate whose wheels stand well apart (3×125): a beam just under the boot, a straight arm
 * angling down to each end axle, as wide as the axle boss, and a V-shaped hanger down to each
 * axle in between. Each arm carries a slot along it; beside each hanger, a pocket runs along the
 * beam to a rib where the arm joins it.
 */
function bridgeOutline(axleX: number[], r: number, top: number, mounts: number[]): FrameOutline {
  const n = axleX.length
  const first = axleX[0]
  const last = axleX[n - 1]
  const boss = r * 0.19
  const crestTop = top - r * 0.04
  const yc = top - r * 0.5 // underside of the beam
  const wall = r * 0.09
  const post = r * 0.1 // clearance from a boss to the end of an arm slot
  const rib = r * 0.14
  const sH = 1.4 // hanger flanks, about 55 degrees

  // Shoulders: where the top edge leaves the beam and runs straight down to the end boss.
  const reach = ((last - first) / (n - 1)) * 0.4
  const xsR = mounts.length ? Math.min(...mounts) - r * 0.1 : first + reach
  const xsF = mounts.length ? Math.max(...mounts) + r * 0.1 : last - reach
  // Tangent point on a boss seen from (px, py): sign +1 is the counter-clockwise one.
  const tangent = (px: number, py: number, cx: number, sign: 1 | -1): Pt => {
    const dx = px - cx
    const dy = py - r
    const a = Math.atan2(dy, dx) + sign * Math.acos(boss / Math.hypot(dx, dy))
    return [cx + boss * Math.cos(a), r + boss * Math.sin(a)]
  }
  const TR = tangent(xsR, crestTop, first, 1)
  const TF = tangent(xsF, crestTop, last, -1)
  const sR = (crestTop - TR[1]) / (xsR - TR[0])
  const sF = (crestTop - TF[1]) / (TF[0] - xsF)
  // Where an underside edge of slope s leaves a boss: on its lower right (rising to the front) or
  // lower left (rising to the rear). The end arms' undersides run parallel to their top edges.
  const lowRight = (cx: number, s: number): Pt => [cx + (boss * s) / Math.hypot(1, s), r - boss / Math.hypot(1, s)]
  const lowLeft = (cx: number, s: number): Pt => [cx - (boss * s) / Math.hypot(1, s), r - boss / Math.hypot(1, s)]

  // Per bay: where the underside leaves each boss and where it meets the beam (or, if the bay is
  // too short for a flat stretch, the apex where the two edges cross).
  const bays = axleX.slice(1).map((b, j) => {
    const a = axleX[j]
    const sa = j === 0 ? sR : sH
    const sb = j === n - 2 ? sF : sH
    const ta = lowRight(a, sa)
    const tb = lowLeft(b, sb)
    let pa: Pt = [ta[0] + (yc - ta[1]) / sa, yc]
    let pb: Pt = [tb[0] - (yc - tb[1]) / sb, yc]
    if (pa[0] > pb[0]) {
      const x = (tb[1] + sb * tb[0] - ta[1] + sa * ta[0]) / (sa + sb)
      pa = pb = [x, ta[1] + sa * (x - ta[0])]
    }
    return { a, b, sa, sb, ta, tb, pa, pb }
  })

  const arcY = (x: number, cx: number) => r + Math.sqrt(Math.max(0, boss * boss - (x - cx) ** 2))
  const lerp = (p: Pt, q: Pt, x: number) => p[1] + ((q[1] - p[1]) * (x - p[0])) / (q[0] - p[0])
  const upper = (x: number) =>
    x <= TR[0]
      ? arcY(x, first)
      : x < xsR
        ? lerp(TR, [xsR, crestTop], x)
        : x <= xsF
          ? crestTop
          : x < TF[0]
            ? lerp([xsF, crestTop], TF, x)
            : arcY(x, last)

  // Outline: key corners with a rounding radius each, arcs around the bosses.
  const pts: Pt[] = []
  const rads: number[] = []
  const push = (p: Pt, rad = 0) => {
    pts.push(p)
    rads.push(rad)
  }
  const ang = (p: Pt, cx: number) => Math.atan2(p[1] - r, p[0] - cx)
  const arc = (cx: number, from: number, to: number) => {
    const steps = Math.max(2, Math.ceil((Math.abs(to - from) / Math.PI) * 18))
    for (let i = 0; i <= steps; i++) {
      const t = from + ((to - from) * i) / steps
      push([cx + boss * Math.cos(t), r + boss * Math.sin(t)])
    }
  }
  // Top edge, rear to front, then around the front boss from the arm's top edge to its underside.
  push([xsR, crestTop], r * 0.6)
  push([xsF, crestTop], r * 0.6)
  arc(last, ang(TF, last), ang(lowLeft(last, sF), last))
  // Underside, front to rear: up to the beam, along it, down and around the next boss.
  for (let j = bays.length - 1; j >= 0; j--) {
    const { a, ta, pa, pb } = bays[j]
    push(pb, r * 0.3)
    if (pa !== pb) push(pa, r * 0.3)
    arc(a, ang(ta, a), j === 0 ? ang(TR, first) - 2 * Math.PI : ang(lowLeft(a, sH), a))
  }
  const outer = fillet(pts, rads, 8)

  const holes: Pt[][] = []
  const hiFlat = crestTop - wall
  const loFlat = yc + wall
  // A slot along an end arm: a stadium inside the strip, from clear of the boss to where the
  // arm's underside meets the beam.
  const armSlot = (cx: number, dir: 1 | -1, s: number, junction: Pt) => {
    const k = Math.hypot(1, s)
    const u: Pt = [dir / k, s / k] // up the arm, toward the middle
    const nU: Pt = [-dir * s / k, 1 / k] // across it, upward
    const t0 = boss + post
    const t1 = (junction[0] - cx) * u[0] + (junction[1] - r) * u[1] - wall
    const w = boss - wall
    if (t1 - t0 < w * 2) return
    const at = (t: number, side: number): Pt => [cx + t * u[0] + side * w * nU[0], r + t * u[1] + side * w * nU[1]]
    holes.push(fillet([at(t0, 1), at(t1, 1), at(t1, -1), at(t0, -1)], w * 0.95, 6))
  }
  const pocket = (poly: Pt[]) => holes.push(fillet(poly, r * 0.08))
  for (const [j, { a, b, sa, sb, ta, tb, pa, pb }] of bays.entries()) {
    const v = pa === pb
    const armA = j === 0
    const armB = j === n - 2
    if (armA) armSlot(first, 1, sR, pa)
    if (armB) armSlot(last, -1, sF, pb)
    // The beam pockets beside the hangers end at a rib: where an arm joins, or mid-bay.
    const xl = armB ? pb[0] - rib : (pa[0] + pb[0]) / 2 - rib / 2
    const xr = armA ? pa[0] + rib : (pa[0] + pb[0]) / 2 + rib / 2
    const flankA = (x: number) => ta[1] + sa * (x - ta[0]) + wall * Math.hypot(1, sa)
    const flankB = (x: number) => tb[1] + sb * (tb[0] - x) + wall * Math.hypot(1, sb)
    const paIn: Pt = [pa[0] - (wall * (Math.hypot(1, sa) - 1)) / sa, loFlat]
    const pbIn: Pt = [pb[0] + (wall * (Math.hypot(1, sb) - 1)) / sb, loFlat]
    if (!armA) {
      // Beside the hanger at a: its strut over the axle is as wide as the boss.
      const xe = a + boss
      const bot: Pt[] = v || xl <= paIn[0] ? [[xl, flankA(xl)]] : [[xl, loFlat], paIn]
      // Floor the pocket above the flank so its corner by the post isn't a sliver.
      const floor = flankA(xe) + r * 0.25
      if (xl - xe > r * 0.2 && hiFlat - bot[0][1] > r * 0.12 && hiFlat - floor > r * 0.12)
        pocket([[xe, hiFlat], [xl, hiFlat], ...bot, [xe + (r * 0.25) / sa, floor], [xe, floor]])
    }
    if (!armB) {
      // Beside the hanger at b.
      const xe = b - boss
      const bot: Pt[] = v || xr >= pbIn[0] ? [[xr, flankB(xr)]] : [[xr, loFlat], pbIn]
      const floor = flankB(xe) + r * 0.25
      if (xe - xr > r * 0.2 && hiFlat - bot[0][1] > r * 0.12 && hiFlat - floor > r * 0.12)
        pocket([[xr, hiFlat], [xe, hiFlat], [xe, floor], [xe - (r * 0.25) / sb, floor], ...bot.slice().reverse()])
    }
  }

  return { outer, holes, axles: axleX.map((x) => [x, r] as const), boss, topAt: upper }
}

/**
 * Rounds every corner of a polygon with arcs of radius `rad` (smaller where an edge is short).
 * `rad` may give one radius per corner; a corner with radius 0 stays sharp.
 */
function fillet(poly: Pt[], rad: number | number[], segs = 3): Pt[] {
  const n = poly.length
  const out: Pt[] = []
  for (let i = 0; i < n; i++) {
    const [px, py] = poly[i]
    const [ax, ay] = poly[(i - 1 + n) % n]
    const [bx, by] = poly[(i + 1) % n]
    const la = Math.hypot(ax - px, ay - py)
    const lb = Math.hypot(bx - px, by - py)
    if (la < 1e-9 || lb < 1e-9) continue
    const rr = typeof rad === 'number' ? rad : rad[i]
    if (rr <= 0) {
      out.push(poly[i])
      continue
    }
    const v1 = [(ax - px) / la, (ay - py) / la]
    const v2 = [(bx - px) / lb, (by - py) / lb]
    const ang = Math.acos(Math.max(-1, Math.min(1, v1[0] * v2[0] + v1[1] * v2[1])))
    // Nearly straight (a sampled curve): keep the point.
    if (ang > Math.PI * 0.92) {
      out.push(poly[i])
      continue
    }
    const t = Math.min(rr / Math.tan(ang / 2), 0.45 * Math.min(la, lb))
    const r = t * Math.tan(ang / 2)
    const bis = [v1[0] + v2[0], v1[1] + v2[1]]
    const bl = Math.hypot(bis[0], bis[1])
    const cx = px + (bis[0] / bl) * (r / Math.sin(ang / 2))
    const cy = py + (bis[1] / bl) * (r / Math.sin(ang / 2))
    const a1 = Math.atan2(py + v1[1] * t - cy, px + v1[0] * t - cx)
    const a2 = Math.atan2(py + v2[1] * t - cy, px + v2[0] * t - cx)
    let da = a2 - a1
    while (da > Math.PI) da -= 2 * Math.PI
    while (da < -Math.PI) da += 2 * Math.PI
    for (let k = 0; k <= segs; k++) {
      const an = a1 + (da * k) / segs
      out.push([cx + r * Math.cos(an), cy + r * Math.sin(an)])
    }
  }
  return out
}
