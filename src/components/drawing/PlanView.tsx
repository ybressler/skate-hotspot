import { useId } from 'react'
import { LANDMARKS, RAYS, f, offsetOutline, smoothClosedPath, type Pt } from '../../domain/geometry'
import { frameLine, lineVAt, type SkateModel } from '../../domain/model'
import type { FramePosition, PainMark, ZoneId } from '../../domain/types'
import { Defs, Label, Paper, ScaleBar } from './common'
import { Markers } from './Markers'


interface Props {
  model: SkateModel
  proposed?: FramePosition
  marks: PainMark[]
  marking: boolean
  /** Id of the selected mark. */
  selected?: string
  onZone?: (z: ZoneId) => void
  onMark?: (id: string) => void
  compact?: boolean
  /** Crop to the boot so tap targets stay large on phones. */
  tight?: boolean
}

export function PlanView({ model, proposed, marks, marking, selected, onZone, onMark, compact, tight }: Props) {
  const ns = `plan${useId().replace(/[^a-z0-9]/gi, '')}`
  const { footL, footW, layout, side } = model
  const s = side === 'R' ? 1 : -1

  const uMin = tight ? -26 : Math.min(layout.runStartU, -6) - 16
  const uMax = tight ? model.bootL + 30 : Math.max(layout.runEndU, model.bootL + 12, footL + 30) + 50
  const vHalf = Math.max(model.bootW / 2 + 10, 64) + (tight ? 12 : 24)
  const X = (u: number) => u
  const Y = (v: number) => s * v
  const map = (p: Pt): Pt => [X(p[0]), Y(p[1])]

  // Frame centreline, true scale. Millimetre moves are shown by the arrows and the mount gauges.
  const lineAt = (ln: { rear: Pt; front: Pt }, u: number) => lineVAt(ln, u)
  const cur = model.line
  const prop = proposed ? frameLine(layout, proposed) : undefined
  const changed =
    prop && (Math.abs(prop.front[1] - cur.front[1]) > 0.05 || Math.abs(prop.rear[1] - cur.rear[1]) > 0.05)

  const shellOuter = offsetOutline(model.last, 3.2)
  const footPath = smoothClosedPath(model.foot, map)
  const lastPath = smoothClosedPath(model.last, map)
  const shellPath = smoothClosedPath(shellOuter, map)

  const run0 = layout.runStartU
  const run1 = layout.runEndU
  const angle = (Math.atan2(Y(lineAt(cur, run1)) - Y(lineAt(cur, run0)), run1 - run0) * 180) / Math.PI
  const midU = (run0 + run1) / 2
  const midV = lineAt(cur, midU)

  const L = (pt: { u: number; v: number }): Pt => [X(pt.u * footL), Y(pt.v * footW)]
  const heel = L(LANDMARKS.heelCentre)

  return (
    <svg
      className="dw dw-plan"
      viewBox={`${f(uMin)} ${f(-vHalf)} ${f(uMax - uMin)} ${f(vHalf * 2)}`}
      role={marking ? 'group' : 'img'}
      aria-label={`Plan view of the ${side === 'R' ? 'right' : 'left'} skate from above, showing the foot inside the boot and the frame centreline.`}
    >
      <Defs ns={ns} />
      <defs>
        <pattern id={`${ns}-carbon`} width={4} height={4} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
          <rect width={4} height={4} fill="var(--dw-shell-fill)" />
          <rect width={2} height={2} fill="var(--dw-carbon)" opacity={0.07} />
          <rect x={2} y={2} width={2} height={2} fill="var(--dw-carbon)" opacity={0.07} />
        </pattern>
        <mask id={`${ns}-outside-last`}>
          <rect x={uMin} y={-vHalf} width={uMax - uMin} height={vHalf * 2} fill="white" />
          <path d={lastPath} fill="black" />
        </mask>
      </defs>
      <Paper ns={ns} x={uMin} y={-vHalf} w={uMax - uMin} h={vHalf * 2} />

      {/* Running gear under the boot */}
      <g transform={`translate(${f(midU)},${f(Y(midV))}) rotate(${f(angle)})`} className="dw-frame">
        <rect x={layout.frameStartU - midU} y={-9} width={layout.frameEndU - layout.frameStartU} height={18} rx={6} fill="var(--dw-frame-fill)" stroke="var(--dw-frame)" strokeWidth={0.8} />
        {layout.wheels.map((w) => (
          <rect
            key={w.u}
            x={w.u - midU - w.d / 2 + 1}
            y={-12}
            width={w.d - 2}
            height={24}
            rx={11}
            fill="var(--dw-wheel-fill)"
            stroke="var(--dw-wheel)"
            strokeWidth={0.9}
          />
        ))}
      </g>

      {/* Boot shell (translucent so the running gear reads through it) */}
      <path d={shellPath} fill={`url(#${ns}-carbon)`} fillOpacity={0.86} stroke="var(--dw-shell)" strokeWidth={1.3} />
      <path d={lastPath} fill="none" stroke="var(--dw-shell)" strokeWidth={0.5} strokeDasharray="3 2" opacity={0.6} />

      {/* Foot, x-ray */}
      <g className="dw-foot">
        <path d={footPath} fill="var(--dw-foot-fill)" stroke="var(--dw-foot)" strokeWidth={0.9} />
        <ellipse cx={heel[0]} cy={heel[1]} rx={footL * 0.1} ry={footW * 0.2} fill="none" stroke="var(--dw-bone)" strokeWidth={0.8} />
        {RAYS.map((r, i) => {
          const b = L({ u: r.base[0], v: r.base[1] })
          const h = L({ u: r.head[0], v: r.head[1] })
          const t = L({ u: r.tip[0], v: r.tip[1] })
          return (
            <g key={i} stroke="var(--dw-bone)" strokeWidth={0.8} fill="none">
              <path d={`M${f(b[0])},${f(b[1])}L${f(h[0])},${f(h[1])}`} />
              <path d={`M${f(h[0])},${f(h[1])}L${f(t[0])},${f(t[1])}`} strokeDasharray="1.5 1.5" />
              <circle cx={f(h[0])} cy={f(h[1])} r={f(r.headR * footW * 0.6)} />
            </g>
          )
        })}
        {(() => {
          const n = L(LANDMARKS.navicular)
          return <ellipse cx={n[0]} cy={n[1]} rx={9} ry={6} fill="none" stroke="var(--dw-bone)" strokeWidth={0.8} />
        })()}
      </g>

      {/* Where the foot is wider than the boot's nominal last */}
      {model.measured && model.sizing.bootWidthMm !== undefined && (
        <path d={footPath} fill={`url(#${ns}-hatch)`} mask={`url(#${ns}-outside-last)`} className="dw-overlap" />
      )}

      {/* Foot axis: heel centre → 2nd toe */}
      <g className="dw-axis">
        <path d={`M${f(uMin + 6)},0H${f(footL + 26)}`} stroke="var(--text-2)" strokeWidth={0.6} strokeDasharray="6 2 1 2" />
        {!compact && !tight && (
          <Label x={uMin + 8} y={s === 1 ? -16 : 21} size={6}>
            foot axis
          </Label>
        )}
      </g>

      {/* Frame centreline: current, then proposed */}
      {(() => {
        const x0 = tight ? uMin : run0 - 8
        const x1 = tight ? uMax - 4 : Math.max(run1, footL + 26) + 6
        return (
          <>
            <FrameLine ns={ns} x0={x0} x1={x1} v0={Y(lineAt(cur, x0))} v1={Y(lineAt(cur, x1))} kind="current" labelled={!tight && !compact} />
            {changed && prop && (
              <FrameLine ns={ns} x0={x0} x1={x1} v0={Y(lineAt(prop, x0))} v1={Y(lineAt(prop, x1))} kind="proposed" labelled={!tight && !compact} />
            )}
          </>
        )
      })()}

      {/* Mount bolts, with an arrow for any proposed move */}
      {(['rear', 'front'] as const).map((k) => {
        const u = k === 'rear' ? layout.rearMountU : layout.frontMountU
        const v = cur[k][1]
        const pv = prop ? prop[k][1] : v
        const d = pv - v
        const dir = Math.sign(d) * s
        return (
          <g key={k} className="dw-mount">
            <rect x={u - 9} y={Y(v) - 3} width={18} height={6} rx={3} fill="var(--dw-paper)" stroke="var(--dw-frame)" strokeWidth={0.7} />
            <circle cx={u} cy={Y(v)} r={2.4} fill="var(--cobalt)" stroke="var(--dw-paper)" strokeWidth={0.8} />
            {changed && Math.abs(d) > 0.05 && (
              <>
                <path d={`M${f(u)},${f(Y(v) + dir * 6)}v${f(dir * 12)}`} stroke="var(--cobalt)" strokeWidth={1.4} markerEnd={`url(#${ns}-arrow)`} />
                <Label x={u + 4} y={Y(v) + dir * 24 + (dir > 0 ? 3 : 0)} size={6.4} tone="cobalt" weight={600}>
                  {Math.abs(d).toFixed(1)} mm
                </Label>
              </>
            )}
          </g>
        )
      })}

      {!compact && (
        <>
          <Label x={uMin + 8} y={-vHalf + 11} size={6.5} tone="ink" weight={600}>
            {side === 'R' ? 'RIGHT' : 'LEFT'} · PLAN
          </Label>
          <Label x={uMin + 8} y={-vHalf + 19} size={5.6}>
            {s === 1 ? 'big-toe side ↑' : 'little-toe side ↑'}
          </Label>
          <ScaleBar x={uMin + 8} y={vHalf - 9} />
        </>
      )}

      <Markers
        ns={ns}
        view="plan"
        place={([u, v]) => [X(u * footL), Y(v * footW)]}
        marks={marks}
        marking={marking}
        selected={selected}
        onZone={onZone}
        onMark={onMark}
      />
    </svg>
  )
}

function FrameLine({
  ns,
  x0,
  x1,
  v0,
  v1,
  kind,
  labelled,
}: {
  ns: string
  x0: number
  x1: number
  v0: number
  v1: number
  kind: 'current' | 'proposed'
  labelled: boolean
}) {
  return (
    <g className={`dw-frameline is-${kind}`}>
      <path
        d={`M${f(x0)},${f(v0)}L${f(x1)},${f(v1)}`}
        stroke="var(--cobalt)"
        strokeWidth={kind === 'current' ? 1.3 : 1.1}
        strokeDasharray={kind === 'proposed' ? '4 2.5' : undefined}
        opacity={kind === 'proposed' ? 0.9 : 1}
        markerEnd={kind === 'current' ? undefined : `url(#${ns}-arrow)`}
      />
      {labelled && (
        <Label x={x1 + 2} y={v1 + (kind === 'current' ? -2.5 : 7.5)} size={6.2} tone="cobalt" weight={600}>
          {kind === 'current' ? 'frame' : 'proposed'}
        </Label>
      )}
    </g>
  )
}
