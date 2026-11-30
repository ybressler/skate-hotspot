import { useId } from 'react'
import { f, smoothClosedPath, type Pt } from '../../domain/geometry'
import { URBAN_CUFF_RISE_MM, type SkateModel } from '../../domain/model'
import type { FootAnswers, FramePosition, PainMark, ZoneId } from '../../domain/types'
import { Defs, Label, Paper } from './common'
import { Markers } from './Markers'

interface Props {
  model: SkateModel
  answers: FootAnswers
  proposed?: FramePosition
  marks: PainMark[]
  marking: boolean
  /** Id of the selected mark. */
  selected?: string
  onZone?: (z: ZoneId) => void
  onMark?: (id: string) => void
  compact?: boolean
  tight?: boolean
}

/** Rear outline of the shell: v as a fraction of ball width (one side), h in mm. */
const SHELL_HALF: Pt[] = [
  [0.36, -7],
  [0.405, 12],
  [0.415, 38],
  [0.385, 64],
  [0.355, 92],
  [0.37, 116],
  [0.4, 129],
]

/** Urban shell: the cuff continues up to about 182 mm. */
const URBAN_HALF: Pt[] = [
  [0.37, -10],
  [0.42, 12],
  [0.43, 38],
  [0.4, 64],
  [0.37, 92],
  [0.36, 130],
  [0.38, 160],
  [0.41, 182],
]

const TILT_DEG = 6

export function RearView({ model, answers, proposed, marks, marking, selected, onZone, onMark, compact }: Props) {
  const ns = `rear${useId().replace(/[^a-z0-9]/gi, '')}`
  const { footW, layout, side } = model
  const urban = model.kind === 'urban'
  const half3 = urban ? URBAN_HALF : SHELL_HALF
  const rimH = urban ? 181 : 127
  const s = side === 'R' ? 1 : -1 // + lateral to the right when seen from behind
  const r = layout.wheels[0].d / 2
  const frameTop = -9
  const axleH = frameTop - (r + 9)
  const groundH = axleH - r

  const roll = answers.balanceTip === 'in' || answers.balanceTip === 'out' ? answers.balanceTip : answers.ankleRoll
  // Tipping inward moves the top of the skate toward the medial side.
  const tilt = roll === 'in' ? -s * TILT_DEG : roll === 'out' ? s * TILT_DEG : 0

  const half = footW * 0.42 + 40
  const vMin = -half
  const vMax = half
  const hTop = urban ? 240 : 196
  const hBot = groundH - 12
  const X = (v: number) => s * v
  const Y = (h: number) => -h

  const outline: Pt[] = [
    ...half3.map(([v, h]) => [v * footW, h] as const),
    ...[...half3].reverse().map(([v, h]) => [-v * footW, h] as const),
  ]
  const shell = smoothClosedPath(outline, ([v, h]) => [X(v), Y(h)])

  const rearV = model.frame.rearMm
  const propV = proposed?.rearMm
  const wheelW = 24

  return (
    <svg
      className="dw dw-rear"
      viewBox={`${f(vMin)} ${f(-hTop)} ${f(vMax - vMin)} ${f(hTop - hBot)}`}
      role={marking ? 'group' : 'img'}
      aria-label={`Rear view of the ${side === 'R' ? 'right' : 'left'} skate${tilt ? `, tipping ${roll === 'in' ? 'inward' : 'outward'}` : ''}.`}
    >
      <Defs ns={ns} />
      <Paper ns={ns} x={vMin} y={-hTop} w={vMax - vMin} h={hTop - hBot} />
      <path d={`M${f(vMin)},${f(Y(groundH))}H${f(vMax)}`} stroke="var(--text-3)" strokeWidth={0.8} />
      {/* Plumb line from the wheel contact point */}
      <path d={`M${f(X(rearV))},${f(Y(groundH))}V${f(-hTop + 6)}`} stroke="var(--text-3)" strokeWidth={0.6} strokeDasharray="5 2 1 2" />

      <g transform={`rotate(${tilt} ${f(X(rearV))} ${f(Y(groundH))})`}>
        {/* Wheel between the two frame rails, seen end-on */}
        <rect x={X(rearV) - wheelW / 2} y={Y(axleH + r)} width={wheelW} height={r * 2} rx={11} fill="var(--dw-wheel-fill)" stroke="var(--dw-wheel)" strokeWidth={1.1} />
        {[-1, 1].map((k) => (
          <rect
            key={k}
            x={X(rearV) + k * (wheelW / 2 + 2.5) - 2}
            y={Y(frameTop)}
            width={4}
            height={frameTop - (axleH - 9)}
            rx={2}
            fill="var(--dw-frame-fill)"
            stroke="var(--dw-frame)"
            strokeWidth={0.8}
          />
        ))}
        <rect x={X(rearV) - wheelW / 2 - 4.5} y={Y(frameTop)} width={wheelW + 9} height={6} rx={2} fill="var(--dw-frame-fill)" stroke="var(--dw-frame)" strokeWidth={0.8} />
        <rect x={X(rearV) - 9} y={Y(-6.5)} width={18} height={3.5} rx={1} fill="var(--dw-frame)" />
        <circle cx={X(rearV)} cy={Y(axleH)} r={3} fill="var(--dw-paper)" stroke="var(--dw-frame)" strokeWidth={0.8} />

        {/* Shell */}
        <path d={shell} fill="var(--dw-shell-fill)" stroke="var(--dw-shell)" strokeWidth={1.3} />
        <path d={`M${f(X(-0.39 * footW))},${f(Y(rimH))}H${f(X(0.39 * footW))}`} stroke="var(--dw-shell)" strokeWidth={3} strokeLinecap="round" opacity={0.85} />

        {/* Heel and leg, x-ray */}
        <g fill="none" stroke="var(--dw-foot)" strokeWidth={0.9} strokeDasharray="3 2">
          <path d={`M${f(X(-0.3 * footW))},${f(Y(0))}Q${f(X(-0.36 * footW))},${f(Y(40))} ${f(X(-0.24 * footW))},${f(Y(80))}L${f(X(-0.21 * footW))},${f(Y(urban ? 225 : 180))}`} />
          <path d={`M${f(X(0.3 * footW))},${f(Y(0))}Q${f(X(0.36 * footW))},${f(Y(40))} ${f(X(0.24 * footW))},${f(Y(80))}L${f(X(0.24 * footW))},${f(Y(urban ? 225 : 180))}`} />
          <path d={`M${f(X(-0.3 * footW))},${f(Y(0))}Q0,${f(Y(-4))} ${f(X(0.3 * footW))},${f(Y(0))}`} />
        </g>
        <ellipse cx={0} cy={Y(26)} rx={footW * 0.2} ry={24} fill="none" stroke="var(--dw-bone)" strokeWidth={0.8} />
        <circle cx={X(-0.36 * footW)} cy={Y(74)} r={9} fill="none" stroke="var(--dw-bone)" strokeWidth={0.8} />
        <circle cx={X(0.36 * footW)} cy={Y(62)} r={9} fill="none" stroke="var(--dw-bone)" strokeWidth={0.8} />
        {/* Heel centre line */}
        <path d={`M0,${f(Y(-4))}V${f(Y(150))}`} stroke="var(--text-2)" strokeWidth={0.6} strokeDasharray="6 2 1 2" />

        <Markers
          ns={ns}
          view="rear"
          place={([v, h], zone) => [X(v * footW), Y(h + (urban && zone?.startsWith('cuff') ? URBAN_CUFF_RISE_MM : 0))]}
          marks={marks}
          marking={marking}
          selected={selected}
          onZone={onZone}
          onMark={onMark}
        />
      </g>

      {/* Rear offset dimension */}
      {Math.abs(rearV) >= 0.25 && !compact && (
        <Label x={X(rearV) + (rearV * s >= 0 ? 16 : -16)} y={Y(axleH)} size={6} tone="cobalt" anchor={rearV * s >= 0 ? 'start' : 'end'} weight={600}>
          {Math.abs(rearV).toFixed(1)} mm {rearV > 0 ? 'out' : 'in'}
        </Label>
      )}
      {propV !== undefined && Math.abs(propV - rearV) > 0.05 && !compact && (
        <Label x={X(propV)} y={Y(groundH) + 9} size={5.6} tone="cobalt" anchor="middle">
          → {Math.abs(propV) < 0.05 ? 'on baseline' : `${Math.abs(propV).toFixed(1)} mm ${propV > 0 ? 'out' : 'in'}`}
        </Label>
      )}

      {!compact && (
        <>
          <Label x={vMin + 6} y={-hTop + 11} size={6.5} tone="ink" weight={600}>
            {side === 'R' ? 'RIGHT' : 'LEFT'} · REAR
          </Label>
          <Label x={vMin + 6} y={-hTop + 19} size={5.6}>
            {s === 1 ? '← big-toe side' : 'little-toe side →'}
          </Label>
          {tilt !== 0 && (
            <Label x={vMax - 6} y={-hTop + 11} size={5.8} anchor="end" tone="heat" weight={600}>
              tips {roll === 'in' ? 'inward' : 'outward'}
            </Label>
          )}
        </>
      )}
    </svg>
  )
}
