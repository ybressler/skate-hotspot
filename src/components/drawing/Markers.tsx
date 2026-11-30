import { markName, pinAt } from '../../domain/pins'
import type { PainMark, ZoneId } from '../../domain/types'
import { ZONES, ZONE_BY_ID, type ViewId, type Zone } from '../../domain/zones'
import { f, type Pt } from '../../domain/geometry'

export interface MarkerProps {
  ns: string
  view: ViewId
  /** Maps a zone's placement for this view into screen (drawing) coordinates. Pins pass no zone. */
  place: (raw: readonly [number, number], zone?: ZoneId) => Pt
  marks: PainMark[]
  marking: boolean
  /** Id of the selected mark. */
  selected?: string
  onZone?: (zone: ZoneId) => void
  onMark?: (id: string) => void
  /** Drawing units per mm (1 for mm-native views). */
  scale?: number
}

/** Hit targets for each zone plus the skater's pain marks, drawn over a view. Pins dropped in 3D sit on top. */
export function Markers({ ns, view, place, marks, marking, selected, onZone, onMark, scale = 1 }: MarkerProps) {
  const zones = ZONES.filter((z) => z.at[view])
  const markByZone = new Map<ZoneId, PainMark[]>()
  for (const m of marks) if (!m.pin) markByZone.set(m.zone, [...(markByZone.get(m.zone) ?? []), m])
  const pins = marks.filter((m) => m.pin?.view === view)

  return (
    <g className="dw-markers">
      {zones.map((z) => {
        const [x, y] = place(z.at[view]!, z.id)
        const zm = markByZone.get(z.id) ?? []
        return (
          <ZoneTarget
            key={z.id}
            ns={ns}
            zone={z}
            x={x}
            y={y}
            r={z.r * scale}
            marks={zm}
            marking={marking}
            selected={!!selected && zm.some((m) => m.id === selected)}
            onZone={onZone}
          />
        )
      })}
      {pins.map((m) => {
        const [x, y] = place(pinAt(m.pin!, view))
        return <PinTarget key={m.id} ns={ns} mark={m} x={x} y={y} k={scale} marking={marking} selected={selected === m.id} onMark={onMark} />
      })}
    </g>
  )
}

/**
 * A pin: a round head on a short needle whose point is the spot, with the heat halo there.
 * Sizes are in mm, scaled by `k`.
 */
function PinTarget({
  ns,
  mark,
  x,
  y,
  k,
  marking,
  selected,
  onMark,
}: {
  ns: string
  mark: PainMark
  x: number
  y: number
  k: number
  marking: boolean
  selected: boolean
  onMark?: (id: string) => void
}) {
  const interactive = marking && !!onMark
  const name = markName(mark)
  const numb = mark.sensation === 'numb'
  const color = numb ? 'var(--numb)' : `var(--heat-${mark.severity})`
  const halo = numb || mark.sensation === 'burning' ? 'numb' : String(mark.severity)
  const R = 4.4 * k
  const L = 9.5 * k
  const hx = x
  const hy = y - L - R * 0.7
  return (
    <g
      className={`dw-zone dw-pin${interactive ? ' is-interactive' : ''}${selected ? ' is-selected' : ''}`}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-label={interactive ? `${name}, marked ${mark.severity} of 3` : undefined}
      aria-expanded={interactive ? selected : undefined}
      aria-controls={interactive && selected ? 'mark-editor' : undefined}
      data-mark-id={interactive ? mark.id : undefined}
      onClick={interactive ? () => onMark!(mark.id) : undefined}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onMark!(mark.id)
              }
            }
          : undefined
      }
    >
      <title>{`${name} · ${ZONE_BY_ID[mark.zone].anatomy}`}</title>
      <circle cx={f(x)} cy={f(y)} r={f(R * 2.4)} fill={`url(#${ns}-halo-${halo})`} pointerEvents="none" />
      {/* Generous invisible hit area over the head and needle. */}
      <circle cx={f(x)} cy={f(y - (L + R) / 2)} r={f((L + 2 * R) * 0.62)} fill="transparent" />
      <circle className="dw-pin-ring" cx={f(hx)} cy={f(hy)} r={f(R + 2.4 * k)} fill="none" stroke="var(--cobalt)" strokeWidth={1.4} />
      <ellipse cx={f(x)} cy={f(y)} rx={f(1.7 * k)} ry={f(0.8 * k)} fill="var(--text)" opacity={0.35} />
      <path d={`M${f(x)},${f(y)}L${f(hx)},${f(hy + R * 0.6)}`} stroke="var(--text-2)" strokeWidth={1.1 * k} strokeLinecap="round" />
      <circle
        className="dw-pin-head"
        cx={f(hx)}
        cy={f(hy)}
        r={f(R)}
        fill={numb ? 'var(--dw-paper)' : color}
        stroke={numb ? color : 'var(--dw-paper)'}
        strokeWidth={numb ? 1.4 : 0.9}
        strokeDasharray={numb ? '1.8 1.4' : undefined}
      />
      <circle cx={f(hx - R * 0.34)} cy={f(hy - R * 0.36)} r={f(R * 0.3)} fill="#fff" opacity={numb ? 0 : 0.55} />
      {numb && <circle cx={f(hx)} cy={f(hy)} r={f(R * 0.36)} fill={color} />}
      {selected && <circle cx={f(hx)} cy={f(hy)} r={f(R + 2.4 * k)} fill="none" stroke="var(--cobalt)" strokeWidth={1.6} className="dw-zone-sel" />}
    </g>
  )
}

function ZoneTarget({
  ns,
  zone,
  x,
  y,
  r,
  marks,
  marking,
  selected,
  onZone,
}: {
  ns: string
  zone: Zone
  x: number
  y: number
  r: number
  marks: PainMark[]
  marking: boolean
  selected: boolean
  onZone?: (zone: ZoneId) => void
}) {
  const top = [...marks].sort((a, b) => b.severity - a.severity)[0]
  const interactive = marking && !!onZone
  // Stable accessible name (the spot), with its state appended, so tests and screen readers find it the same way.
  const label = `${zone.name}${top ? `, marked ${top.severity} of 3` : ''}`

  return (
    <g
      className={`dw-zone${interactive ? ' is-interactive' : ''}${selected ? ' is-selected' : ''}${top ? ' has-mark' : ''}`}
      role={interactive ? 'button' : undefined}
      tabIndex={interactive ? 0 : undefined}
      aria-label={interactive ? label : undefined}
      aria-expanded={interactive ? selected : undefined}
      aria-controls={interactive && selected ? 'mark-editor' : undefined}
      onClick={interactive ? () => onZone!(zone.id) : undefined}
      onKeyDown={
        interactive
          ? (e) => {
              if (e.key === 'Enter' || e.key === ' ') {
                e.preventDefault()
                onZone!(zone.id)
              }
            }
          : undefined
      }
    >
      <title>{`${zone.name} · ${zone.anatomy}`}</title>
      {/* Generous invisible hit area so taps on phones land. */}
      <circle cx={f(x)} cy={f(y)} r={f(r * 1.25)} fill="transparent" />
      {top && <PainGlyph ns={ns} mark={top} x={x} y={y} r={r} count={marks.length} />}
      {!top && interactive && (
        <circle
          className="dw-zone-ring"
          cx={f(x)}
          cy={f(y)}
          r={f(r * 0.5)}
          fill="var(--panel)"
          fillOpacity={0.35}
          stroke="var(--text-3)"
          strokeWidth={0.8}
          strokeOpacity={0.8}
          strokeDasharray="2 2"
        />
      )}
      {!top && interactive && <circle cx={f(x)} cy={f(y)} r={1.3} fill="var(--text-3)" className="dw-zone-dot" />}
      {selected && (
        <circle cx={f(x)} cy={f(y)} r={f(r * 0.95)} fill="none" stroke="var(--cobalt)" strokeWidth={1.6} className="dw-zone-sel" />
      )}
    </g>
  )
}

export function PainGlyph({
  ns,
  mark,
  x,
  y,
  r,
  count = 1,
}: {
  ns: string
  mark: PainMark
  x: number
  y: number
  r: number
  count?: number
}) {
  const numb = mark.sensation === 'numb' || mark.sensation === 'burning'
  const color = mark.sensation === 'numb' ? 'var(--numb)' : `var(--heat-${mark.severity})`
  const core = r * (0.36 + mark.severity * 0.08)
  const halo = numb ? 'numb' : String(mark.severity)
  return (
    <g className="dw-pain" pointerEvents="none">
      <circle cx={f(x)} cy={f(y)} r={f(r * 1.6)} fill={`url(#${ns}-halo-${halo})`} />
      {mark.sensation === 'sharp' ? (
        <path
          d={`M${f(x)},${f(y - core * 1.25)}L${f(x + core * 0.55)},${f(y)}L${f(x)},${f(y + core * 1.25)}L${f(x - core * 0.55)},${f(y)}Z M${f(x - core * 1.25)},${f(y)}L${f(x)},${f(y - core * 0.55)}L${f(x + core * 1.25)},${f(y)}L${f(x)},${f(y + core * 0.55)}Z`}
          fill={color}
          stroke="var(--dw-paper)"
          strokeWidth={0.8}
        />
      ) : mark.sensation === 'numb' ? (
        <>
          <circle cx={f(x)} cy={f(y)} r={f(core)} fill="var(--dw-paper)" stroke={color} strokeWidth={1.6} strokeDasharray="2 1.6" />
          <circle cx={f(x)} cy={f(y)} r={f(core * 0.35)} fill={color} />
        </>
      ) : mark.sensation === 'rubbing' ? (
        <>
          <circle cx={f(x)} cy={f(y)} r={f(core)} fill={color} stroke="var(--dw-paper)" strokeWidth={0.8} />
          <path
            d={`M${f(x - core * 0.6)},${f(y + core * 0.15)}q${f(core * 0.3)},${f(-core * 0.5)} ${f(core * 0.6)},0t${f(core * 0.6)},0`}
            stroke="var(--dw-paper)"
            strokeWidth={1}
            fill="none"
          />
        </>
      ) : mark.sensation === 'cramp' ? (
        <>
          <circle cx={f(x)} cy={f(y)} r={f(core)} fill={color} stroke="var(--dw-paper)" strokeWidth={0.8} />
          <path
            d={`M${f(x - core * 0.6)},${f(y + core * 0.25)}l${f(core * 0.3)},${f(-core * 0.5)}l${f(core * 0.3)},${f(core * 0.5)}l${f(core * 0.3)},${f(-core * 0.5)}l${f(core * 0.3)},${f(core * 0.5)}`}
            stroke="var(--dw-paper)"
            strokeWidth={1}
            fill="none"
            strokeLinejoin="round"
          />
        </>
      ) : mark.sensation === 'burning' ? (
        <>
          <circle cx={f(x)} cy={f(y)} r={f(core)} fill={color} stroke="var(--dw-paper)" strokeWidth={0.8} />
          <circle cx={f(x)} cy={f(y)} r={f(core * 0.5)} fill="none" stroke="var(--dw-paper)" strokeWidth={0.9} />
        </>
      ) : (
        <circle cx={f(x)} cy={f(y)} r={f(core)} fill={color} stroke="var(--dw-paper)" strokeWidth={0.8} />
      )}
      {count > 1 && (
        <g>
          <circle cx={f(x + core * 0.95)} cy={f(y - core * 0.95)} r={3.6} fill="var(--text)" />
          <text
            x={f(x + core * 0.95)}
            y={f(y - core * 0.95 + 1.5)}
            fontSize={4.6}
            textAnchor="middle"
            fill="var(--panel)"
            fontFamily="var(--font-data)"
            fontWeight={600}
          >
            {count}
          </text>
        </g>
      )}
    </g>
  )
}
