import { useId } from 'react'
import { f, smoothClosedPath, smoothOpenPath, type Pt } from '../../domain/geometry'
import { URBAN_CUFF_RISE_MM, type SkateModel } from '../../domain/model'
import { frameOutline } from '../../domain/frameShape'
import { WHEELS } from '../../domain/equipment'
import type { PainMark, ZoneId } from '../../domain/types'
import { Defs, Label, Paper, ScaleBar } from './common'
import { Markers } from './Markers'

interface Props {
  model: SkateModel
  face: 'medial' | 'lateral'
  marks: PainMark[]
  marking: boolean
  /** Id of the selected mark. */
  selected?: string
  onZone?: (z: ZoneId) => void
  onMark?: (id: string) => void
  compact?: boolean
  tight?: boolean
}

/** Outer shell profile: u as a fraction of boot length, h in mm above the insole. */
const SHELL: Pt[] = [
  [0.0, -7],
  [0.5, -7],
  [0.97, -7],
  [1.008, -3],
  [1.026, 5],
  [1.028, 14],
  [1.012, 23],
  [0.975, 30],
  [0.92, 35],
  [0.82, 40],
  [0.7, 46],
  [0.6, 53],
  [0.5, 62],
  [0.43, 71],
  [0.38, 81],
  [0.345, 92],
  [0.325, 99],
  [0.27, 104],
  [0.19, 110],
  [0.11, 117],
  [0.04, 122],
  [0.0, 123],
  [-0.012, 112],
  [-0.026, 88],
  [-0.04, 58],
  [-0.044, 30],
  [-0.035, 8],
  [-0.015, -5],
]

/** Urban hard shell: taller hinged cuff, fuller toe. */
const URBAN_SHELL: Pt[] = [
  [0.0, -10],
  [0.5, -10],
  [0.97, -10],
  [1.01, -5],
  [1.035, 6],
  [1.04, 18],
  [1.026, 30],
  [0.99, 40],
  [0.93, 46],
  [0.82, 52],
  [0.7, 58],
  [0.6, 65],
  [0.5, 75],
  [0.43, 88],
  [0.38, 104],
  [0.35, 124],
  [0.33, 150],
  [0.31, 172],
  [0.22, 178],
  [0.1, 182],
  [0.0, 182],
  [-0.03, 178],
  [-0.04, 150],
  [-0.035, 120],
  [-0.03, 95],
  [-0.045, 60],
  [-0.05, 30],
  [-0.04, 8],
  [-0.02, -6],
]

/** Foot and lower leg profile (x-ray): u as a fraction of foot length, h in mm. */
const LEG_FRONT: Pt[] = [
  [0.06, 0],
  [0.5, 0],
  [0.95, 0],
  [0.99, 4],
  [0.998, 11],
  [0.975, 19],
  [0.9, 24],
  [0.78, 31],
  [0.62, 44],
  [0.47, 57],
  [0.36, 70],
  [0.3, 86],
  [0.285, 120],
  [0.29, 168],
]
const LEG_BACK: Pt[] = [
  [0.07, 168],
  [0.055, 120],
  [0.04, 88],
  [0.022, 62],
  [0.0, 36],
  [0.006, 14],
  [0.03, 3],
  [0.06, 0],
]

export function SideView({ model, face, marks, marking, selected, onZone, onMark, compact, tight }: Props) {
  const ns = `side${face}${useId().replace(/[^a-z0-9]/gi, '')}`
  const { footL, bootL, layout } = model
  const urban = model.kind === 'urban'
  const r = layout.wheels[0].d / 2
  const frameTop = urban ? -12 : -9
  const axleH = frameTop - (r + Math.min(9, WHEELS[layout.setup].deck))
  const groundH = axleH - r

  const uMin = tight ? -30 : Math.min(layout.runStartU, -14) - 18
  const uMax = tight ? bootL + 26 : Math.max(layout.runEndU, bootL + 14) + 18
  const hTop = urban ? 222 : 182
  const hBot = groundH - 10
  const X = (u: number) => u
  const Y = (h: number) => -h

  const shell = smoothClosedPath((urban ? URBAN_SHELL : SHELL).map(([u, h]) => [u * bootL, h] as const), ([u, h]) => [X(u), Y(h)])
  const legTop = (h: number) => (urban && h >= 168 ? 208 : h)
  const front = smoothOpenPath(LEG_FRONT.map(([u, h]) => [u * footL, legTop(h)] as const), ([u, h]) => [X(u), Y(h)])
  const back = smoothOpenPath(LEG_BACK.map(([u, h]) => [u * footL, legTop(h)] as const), ([u, h]) => [X(u), Y(h)])

  const malleolus = face === 'medial' ? { u: 0.19, h: 74 } : { u: 0.15, h: 62 }
  const eyelets = [0.47, 0.53, 0.59, 0.65, 0.71, 0.77].map((k) => {
    const u = k * bootL
    const h = interpTop(k) - 6
    return [u, h] as const
  })

  return (
    <svg
      className="dw dw-side"
      viewBox={`${f(uMin)} ${f(-hTop)} ${f(uMax - uMin)} ${f(hTop - hBot)}`}
      role={marking ? 'group' : 'img'}
      aria-label={`${face === 'medial' ? 'Inside' : 'Outside'} view of the ${model.side === 'R' ? 'right' : 'left'} skate.`}
    >
      <Defs ns={ns} />
      <defs>
        <pattern id={`${ns}-carbon`} width={4} height={4} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width={4} height={4} fill="var(--dw-shell-fill)" />
          <rect width={2} height={2} fill="var(--dw-carbon)" opacity={0.09} />
          <rect x={2} y={2} width={2} height={2} fill="var(--dw-carbon)" opacity={0.09} />
        </pattern>
      </defs>
      <Paper ns={ns} x={uMin} y={-hTop} w={uMax - uMin} h={hTop - hBot} />

      {/* Ground */}
      <path d={`M${f(uMin)},${f(Y(groundH))}H${f(uMax)}`} stroke="var(--text-3)" strokeWidth={0.8} />

      {/* Wheels, then the frame rail over them */}
      <g className="dw-frame">
        {layout.wheels.map((w) => (
          <g key={w.u}>
            <circle cx={f(w.u)} cy={f(Y(axleH))} r={f(r)} fill="var(--dw-wheel-fill)" stroke="var(--dw-wheel)" strokeWidth={1.1} />
            <circle cx={f(w.u)} cy={f(Y(axleH))} r={f(r * 0.6)} fill="none" stroke="var(--dw-wheel)" strokeWidth={0.5} opacity={0.55} />
          </g>
        ))}
        {(() => {
          // Ground-up frame outline, flipped into the drawing's h axis.
          const fo = frameOutline(
            layout.wheels.map((w) => w.u),
            r,
            frameTop - groundH,
            [layout.rearMountU, layout.frontMountU],
            model.kind === 'urban' ? 'urban' : 'race',
          )
          const toPath = (pts: readonly (readonly [number, number])[]) =>
            pts.map(([x, y], i) => `${i ? 'L' : 'M'}${f(X(x))},${f(Y(groundH + y))}`).join('') + 'Z'
          return (
            <>
              <path d={toPath(fo.outer) + fo.holes.map(toPath).join('')} fill="var(--dw-frame-fill)" fillRule="evenodd" stroke="var(--dw-frame)" strokeWidth={0.9} strokeLinejoin="round" />
              {fo.axles.map(([x, y]) => (
                <g key={x}>
                  <circle cx={f(X(x))} cy={f(Y(groundH + y))} r={f(fo.boss * 0.78)} fill="var(--dw-frame-fill)" stroke="var(--dw-frame)" strokeWidth={0.7} />
                  <path d={hexPath(X(x), Y(groundH + y), fo.boss * 0.42)} fill="var(--dw-paper)" stroke="var(--dw-frame)" strokeWidth={0.7} />
                </g>
              ))}
            </>
          )
        })()}
        {[layout.rearMountU, layout.frontMountU].map((u) => (
          <rect key={u} x={u - 10} y={Y(-6.5)} width={20} height={4} rx={1} fill="var(--dw-frame)" />
        ))}
      </g>

      {/* Boot */}
      <g className="dw-boot">
        <path d={shell} fill={`url(#${ns}-carbon)`} stroke="var(--dw-shell)" strokeWidth={1.3} />
        {/* toe protector */}
        <path
          d={smoothOpenPath(
            [
              [0.9 * bootL, -7],
              [0.97 * bootL, -6],
              [1.024 * bootL, 6],
              [1.026 * bootL, 18],
              [1.01 * bootL, 27],
            ],
            ([u, h]) => [X(u), Y(h)],
          )}
          fill="none"
          stroke="var(--dw-shell)"
          strokeWidth={2.4}
          strokeLinecap="round"
          opacity={0.55}
        />
        {/* sole line */}
        <path d={`M${f(-0.03 * bootL)},${f(Y(0))}H${f(0.985 * bootL)}`} stroke="var(--dw-shell)" strokeWidth={0.5} opacity={0.5} />
        {/* heel counter seam */}
        <path
          d={smoothOpenPath(
            [
              [0.2 * bootL, -7],
              [0.19 * bootL, 22],
              [0.12 * bootL, 52],
              [0.02 * bootL, 70],
            ],
            ([u, h]) => [X(u), Y(h)],
          )}
          fill="none"
          stroke="var(--dw-shell)"
          strokeWidth={0.6}
          strokeDasharray="2.5 2"
          opacity={0.7}
        />
        {urban && (
          <g>
            <path
              d={smoothOpenPath(
                [
                  [0.37 * bootL, 112],
                  [0.3 * bootL, 100],
                  [0.17 * bootL, 92],
                  [0.02 * bootL, 100],
                ],
                ([u, h]) => [X(u), Y(h)],
              )}
              fill="none"
              stroke="var(--dw-shell)"
              strokeWidth={0.8}
            />
            <circle cx={f(0.17 * bootL)} cy={f(Y(72))} r={4} fill="var(--dw-paper)" stroke="var(--dw-shell)" strokeWidth={1} />
            <path d={`M${f(0.33 * bootL)},${f(Y(160))}L${f(0.06 * bootL)},${f(Y(150))}`} stroke="var(--dw-shell)" strokeWidth={5} strokeLinecap="round" opacity={0.4} />
            <rect x={0.2 * bootL} y={Y(162)} width={14} height={9} rx={2} fill="var(--dw-paper)" stroke="var(--dw-shell)" strokeWidth={0.9} />
          </g>
        )}
        {/* cuff roll */}
        <path
          display={urban ? 'none' : undefined}
          d={smoothOpenPath(
            [
              [0.325 * bootL, 98],
              [0.19 * bootL, 108.5],
              [0.08 * bootL, 118.5],
              [0.0, 121.5],
            ],
            ([u, h]) => [X(u), Y(h)],
          )}
          fill="none"
          stroke="var(--dw-shell)"
          strokeWidth={3.2}
          strokeLinecap="round"
          opacity={0.85}
        />
        {/* buckle strap */}
        <path
          display={urban ? 'none' : undefined}
          d={`M${f(0.37 * bootL)},${f(Y(84))}L${f(0.19 * bootL)},${f(Y(80))}`}
          stroke="var(--dw-shell)"
          strokeWidth={4}
          strokeLinecap="round"
          opacity={0.35}
        />
        {eyelets.map(([u, h]) => (
          <circle key={u} cx={f(u)} cy={f(Y(h))} r={1.5} fill="var(--dw-paper)" stroke="var(--dw-shell)" strokeWidth={0.6} />
        ))}
      </g>

      {/* Foot and leg, x-ray */}
      <g className="dw-foot" fill="none" stroke="var(--dw-foot)" strokeWidth={0.9} strokeDasharray="3 2">
        <path d={front} />
        <path d={back} />
        <circle cx={f(malleolus.u * footL)} cy={f(Y(malleolus.h))} r={10} stroke="var(--dw-bone)" strokeDasharray="none" />
        {face === 'medial' ? (
          <circle cx={f(0.37 * footL)} cy={f(Y(32))} r={6} stroke="var(--dw-bone)" strokeDasharray="none" />
        ) : (
          <circle cx={f(0.45 * footL)} cy={f(Y(15))} r={5} stroke="var(--dw-bone)" strokeDasharray="none" />
        )}
      </g>
      {/* Leg break line */}
      <path
        d={`M${f(0.03 * footL)},${f(Y(urban ? 210 : 170))}l6,-3l6,3l6,-3l6,3l6,-3l6,3l6,-3l6,3l6,-3l6,3l6,-3l6,3`}
        stroke="var(--text-3)"
        strokeWidth={0.6}
        fill="none"
      />

      {!compact && (
        <>
          <Label x={uMin + 8} y={-hTop + 11} size={6.5} tone="ink" weight={600}>
            {model.side === 'R' ? 'RIGHT' : 'LEFT'} · {face === 'medial' ? 'INSIDE' : 'OUTSIDE'}
          </Label>
          <Label x={uMin + 8} y={-hTop + 19} size={5.6}>
            {layout.setup.replace('x', '×')} · {layout.mount} mm mount
          </Label>
          {!tight && <ScaleBar x={uMax - 78} y={-hTop + 12} />}
        </>
      )}

      <Markers
        ns={ns}
        view={face}
        place={([u, h], zone) => [X(u * footL), Y(h + (urban && zone?.startsWith('cuff') ? URBAN_CUFF_RISE_MM : 0))]}
        marks={marks}
        marking={marking}
        selected={selected}
        onZone={onZone}
        onMark={onMark}
      />
    </svg>
  )
}

/** Hexagonal axle-bolt head. */
function hexPath(cx: number, cy: number, r: number): string {
  return (
    Array.from({ length: 6 }, (_, i) => {
      const a = (Math.PI / 3) * i + Math.PI / 6
      return `${i ? 'L' : 'M'}${f(cx + r * Math.cos(a))},${f(cy + r * Math.sin(a))}`
    }).join('') + 'Z'
  )
}

/** Height of the shell's top line at a fraction of boot length (for placing eyelets). */
function interpTop(k: number): number {
  const top = SHELL.slice(8, 17) // toe → cuff front, decreasing u
  for (let i = 0; i < top.length - 1; i++) {
    const [u0, h0] = top[i]
    const [u1, h1] = top[i + 1]
    if (k <= u0 && k >= u1) return h0 + ((h1 - h0) * (k - u0)) / (u1 - u0)
  }
  return 60
}
