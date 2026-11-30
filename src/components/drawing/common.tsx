import type { ReactNode } from 'react'
import { f } from '../../domain/geometry'

/** Shared <defs>: paper grid, overlap hatch, heat halos. Ids are namespaced per view. */
export function Defs({ ns, gridMinor = 10 }: { ns: string; gridMinor?: number }) {
  const major = gridMinor * 5
  return (
    <defs>
      <pattern id={`${ns}-grid`} width={major} height={major} patternUnits="userSpaceOnUse">
        <path
          d={Array.from({ length: 5 }, (_, i) => `M${i * gridMinor},0V${major}M0,${i * gridMinor}H${major}`).join('')}
          stroke="var(--dw-grid)"
          strokeWidth={0.35}
          fill="none"
        />
        <path d={`M0,0V${major}M0,0H${major}`} stroke="var(--dw-grid)" strokeWidth={0.9} fill="none" />
      </pattern>
      <pattern id={`${ns}-hatch`} width={3} height={3} patternUnits="userSpaceOnUse" patternTransform="rotate(45)">
        <rect width={3} height={3} fill="var(--dw-overlap)" />
        <path d="M0,0V3" stroke="var(--heat-3)" strokeWidth={0.8} />
      </pattern>
      {(['1', '2', '3', 'numb'] as const).map((k) => (
        <radialGradient key={k} id={`${ns}-halo-${k}`}>
          <stop offset="0%" stopColor={k === 'numb' ? 'var(--numb)' : `var(--heat-${k})`} stopOpacity={0.55} />
          <stop offset="55%" stopColor={k === 'numb' ? 'var(--numb)' : `var(--heat-${k})`} stopOpacity={0.18} />
          <stop offset="100%" stopColor={k === 'numb' ? 'var(--numb)' : `var(--heat-${k})`} stopOpacity={0} />
        </radialGradient>
      ))}
      <marker id={`${ns}-arrow`} viewBox="0 0 10 10" refX="8" refY="5" markerWidth="5" markerHeight="5" orient="auto-start-reverse">
        <path d="M0,0L10,5L0,10z" fill="var(--cobalt)" />
      </marker>
      <marker id={`${ns}-tick`} viewBox="0 0 10 10" refX="5" refY="5" markerWidth="6" markerHeight="6" orient="auto">
        <path d="M5,0V10" stroke="var(--text-2)" strokeWidth={1.4} />
      </marker>
    </defs>
  )
}

export function Paper({ ns, x, y, w, h }: { ns: string; x: number; y: number; w: number; h: number }) {
  return (
    <>
      <rect x={x} y={y} width={w} height={h} fill="var(--dw-paper)" />
      <rect x={x} y={y} width={w} height={h} fill={`url(#${ns}-grid)`} />
    </>
  )
}

/** Small mono label used for dimensions and callouts. Size is in drawing mm. */
export function Label({
  x,
  y,
  children,
  anchor = 'start',
  size = 7,
  tone = 'muted',
  weight = 500,
}: {
  x: number
  y: number
  children: ReactNode
  anchor?: 'start' | 'middle' | 'end'
  size?: number
  tone?: 'muted' | 'ink' | 'cobalt' | 'heat'
  weight?: number
}) {
  const fill =
    tone === 'ink' ? 'var(--text)' : tone === 'cobalt' ? 'var(--cobalt)' : tone === 'heat' ? 'var(--heat-3)' : 'var(--text-2)'
  return (
    <text
      x={f(x)}
      y={f(y)}
      textAnchor={anchor}
      fontSize={size}
      fontFamily="var(--font-data)"
      fontWeight={weight}
      fill={fill}
      className="dw-label"
    >
      {children}
    </text>
  )
}

/** Scale bar in mm, drawn at the bottom-left of a view. */
export function ScaleBar({ x, y, mm = 50, size = 6.5 }: { x: number; y: number; mm?: number; size?: number }) {
  const ticks = [0, mm / 5, (2 * mm) / 5, (3 * mm) / 5, (4 * mm) / 5, mm]
  return (
    <g aria-hidden="true">
      <path d={`M${x},${y}H${x + mm}`} stroke="var(--text-2)" strokeWidth={0.8} />
      {ticks.map((t, i) => (
        <path
          key={t}
          d={`M${x + t},${y}v${i === 0 || i === ticks.length - 1 ? -4 : -2}`}
          stroke="var(--text-2)"
          strokeWidth={0.8}
        />
      ))}
      <Label x={x + mm + 3} y={y + 0.5} size={size}>
        {mm} mm
      </Label>
    </g>
  )
}
