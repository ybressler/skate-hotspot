import { f } from '../domain/geometry'

interface Props {
  label: string
  value: number
  proposed?: number
  min?: number
  max?: number
}

/**
 * A millimetre ruler for one mount: where the frame centreline sits relative to
 * Bont's baseline, with any proposed move. Big-toe side is always on the left.
 */
export function MountGauge({ label, value, proposed, min = -10, max = 6 }: Props) {
  const W = 220
  const pad = 12
  const x = (mm: number) => pad + ((mm - min) / (max - min)) * (W - pad * 2)
  const ticks = Array.from({ length: max - min + 1 }, (_, i) => min + i)
  const moving = proposed !== undefined && Math.abs(proposed - value) > 0.05
  const clamp = (v: number) => Math.min(max, Math.max(min, v))

  return (
    <figure className="gauge">
      <figcaption className="gauge-label">
        <span>{label}</span>
        <span className="gauge-value">
          {describe(value)}
          {moving && <> → <b>{describe(proposed!)}</b></>}
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${W} 38`} role="img" aria-label={`${label}: ${describe(value)}${moving ? `, proposed ${describe(proposed!)}` : ''}`}>
        <rect x={pad} y={14} width={W - pad * 2} height={8} rx={4} fill="var(--panel-2)" stroke="var(--line-strong)" strokeWidth={0.6} />
        {ticks.map((t) => (
          <g key={t}>
            <path d={`M${f(x(t))},${t === 0 ? 10 : t % 2 === 0 ? 14 : 16}V${t === 0 ? 26 : t % 2 === 0 ? 22 : 20}`} stroke={t === 0 ? 'var(--text)' : 'var(--text-3)'} strokeWidth={t === 0 ? 1 : 0.6} />
            {t % 2 === 0 && (
              <text x={f(x(t))} y={35} fontSize={6.2} textAnchor="middle" fill="var(--text-3)" fontFamily="var(--font-data)">
                {t > 0 ? `+${t}` : t}
              </text>
            )}
          </g>
        ))}
        {moving && (
          <>
            <path d={`M${f(x(clamp(value)))},18H${f(x(clamp(proposed!)))}`} stroke="var(--cobalt)" strokeWidth={1.4} strokeDasharray="2 1.5" />
            <path
              d={`M${f(x(clamp(proposed!)))},9l-3.2,-5.5h6.4z`}
              fill="none"
              stroke="var(--cobalt)"
              strokeWidth={1}
            />
          </>
        )}
        <path d={`M${f(x(clamp(value)))},9l-3.5,-6h7z`} fill="var(--cobalt)" />
        <circle cx={f(x(clamp(value)))} cy={18} r={2.6} fill="var(--cobalt)" stroke="var(--panel)" strokeWidth={0.8} />
      </svg>
      <div className="gauge-ends" aria-hidden="true">
        <span>← big toe</span>
        <span>little toe →</span>
      </div>
    </figure>
  )
}

function describe(mm: number): string {
  if (Math.abs(mm) < 0.05) return 'on baseline'
  return `${Math.abs(mm).toFixed(1)} mm ${mm < 0 ? 'in' : 'out'}`
}
