import { useEffect, useMemo, useRef, useState, useSyncExternalStore } from 'react'
import { footOutline, smoothClosedPath } from '../domain/geometry'
import type { SessionState, Side, ZoneId } from '../domain/types'
import { ZONE_BY_ID } from '../domain/zones'
import { diagnose } from '../engine/engine'
import { FORMS, FORM_BY_ID } from './forms'
import { bootOf, wheelsOf } from '../domain/equipment'
import { CYCLE_SECONDS, LEG_FAULTS, geoFor, legPhase, pose, SCENARIOS, type FaultSide, type LegPhase, type Pose, type ScenarioId } from './kinematics'
import { cycleDose, cycleSeries, matchForms, poseLoads, type ZoneLoad } from './load'
import { SkaterScene, type Anchor, type SceneColors, type ViewPreset } from './scene'
import './motion.css'

interface Live {
  pose: Pose
  loads: Record<Side, ZoneLoad>
}

/**
 * The live pose changes about ten times a second. Only the readouts that show it subscribe,
 * so the rest of the lab (form list, matches, bars) doesn't re-render with every update.
 */
interface LiveStore {
  get: () => Live
  set: (v: Live) => void
  subscribe: (cb: () => void) => () => void
}
function createLiveStore(initial: Live): LiveStore {
  let value = initial
  const subs = new Set<() => void>()
  return {
    get: () => value,
    set: (v) => {
      value = v
      subs.forEach((cb) => cb())
    },
    subscribe: (cb) => {
      subs.add(cb)
      return () => subs.delete(cb)
    },
  }
}
const useLive = (store: LiveStore) => useSyncExternalStore(store.subscribe, store.get)

const VIEWS: { id: ViewPreset; label: string }[] = [
  { id: 'three-quarter', label: '¾' },
  { id: 'side', label: 'Side' },
  { id: 'front', label: 'Front' },
  { id: 'rear', label: 'Rear' },
  { id: 'top', label: 'Top' },
  { id: 'skates', label: 'Skates' },
]
const SPEEDS = [0.25, 0.5, 1]
const SIDES: Side[] = ['L', 'R']

export default function MotionLab({ session, onOpenBench }: { session: SessionState; onOpenBench?: () => void }) {
  const reduced = typeof window !== 'undefined' && window.matchMedia?.('(prefers-reduced-motion: reduce)').matches
  const boot = bootOf(session.skater)
  const geo = useMemo(() => geoFor(wheelsOf(session.skater), boot.kind), [session.skater, boot.kind])
  const initial = useMemo(() => topMatch(session), [session])
  const [scenario, setScenario] = useState<ScenarioId>(() => initial?.id ?? 'good')
  const [faultSide, setFaultSide] = useState<FaultSide>(() => initial?.side ?? 'both')
  const [playing, setPlaying] = useState(!reduced)
  const [speed, setSpeed] = useState(0.5)
  const [arms, setArms] = useState<'swing' | 'back'>('swing')
  const [labels, setLabels] = useState(true)
  const [view, setView] = useState<ViewPreset>('three-quarter')
  const [failed, setFailed] = useState(() => !hasWebGL())
  const [live] = useState(() => {
    const p = pose(scenario, 0.25, { arms: arms === 'back' ? 1 : 0, geo, side: faultSide })
    return createLiveStore({ pose: p, loads: poseLoads(p, scenario) })
  })

  const hostRef = useRef<HTMLDivElement>(null)
  const sceneRef = useRef<SkaterScene | null>(null)
  const overlayRef = useRef<HTMLDivElement>(null)
  const linesRef = useRef<SVGSVGElement>(null)
  const phaseRef = useRef(0.25)
  // The render loop reads the latest controls through a ref, so it never restarts.
  const stateRef = useRef({ scenario, playing, speed, arms, faultSide })
  useEffect(() => {
    stateRef.current = { scenario, playing, speed, arms, faultSide }
  }, [scenario, playing, speed, arms, faultSide])
  // Arms blend between swinging (0) and on the back (1), eased over about half a second.
  const armsRef = useRef(arms === 'back' ? 1 : 0)

  const marks = useMemo(() => ({ L: session.feet.L.marks, R: session.feet.R.marks }), [session])

  // Build the scene once.
  useEffect(() => {
    const host = hostRef.current
    if (!host || failed) return
    let scene: SkaterScene
    try {
      scene = new SkaterScene(host, readColors(), geo)
    } catch {
      const id = requestAnimationFrame(() => setFailed(true))
      return () => cancelAnimationFrame(id)
    }
    sceneRef.current = scene
    let lastUi = 0
    let cache: { key: string; frame: Live } | undefined
    scene.tick = (dt) => {
      const st = stateRef.current
      if (st.playing) phaseRef.current = (phaseRef.current + (dt * st.speed) / CYCLE_SECONDS) % 1
      const target = st.arms === 'back' ? 1 : 0
      if (armsRef.current !== target) {
        const step = dt / 0.55
        armsRef.current = target > armsRef.current ? Math.min(target, armsRef.current + step) : Math.max(target, armsRef.current - step)
      }
      // Same inputs, same frame object: lets the scene skip redraws while paused.
      const key = `${st.scenario}|${st.faultSide}|${armsRef.current}|${phaseRef.current}`
      if (cache?.key === key) return cache.frame
      const p = pose(st.scenario, phaseRef.current, { arms: armsRef.current, geo, side: st.faultSide })
      const loads = poseLoads(p, st.scenario)
      cache = { key, frame: { pose: p, loads } }
      const now = performance.now()
      if (now - lastUi > 90) {
        lastUi = now
        live.set({ pose: p, loads })
      }
      return cache.frame
    }
    const overlay = createOverlay()
    scene.onFrame = (anchors, p) => overlay(anchors, p, overlayRef.current, linesRef.current)

    const recolor = () => scene.setColors(readColors())
    const mq = window.matchMedia('(prefers-color-scheme: dark)')
    mq.addEventListener('change', recolor)
    const mo = new MutationObserver(recolor)
    mo.observe(document.documentElement, { attributes: true, attributeFilter: ['data-theme'] })
    return () => {
      mq.removeEventListener('change', recolor)
      mo.disconnect()
      overlay.dispose()
      scene.dispose()
      sceneRef.current = null
    }
  }, [failed, geo, live])

  useEffect(() => sceneRef.current?.setPlaying(playing), [playing])
  useEffect(() => sceneRef.current?.setMarks(marks), [marks])
  useEffect(() => sceneRef.current?.setView(view), [view])

  const form = FORM_BY_ID[scenario]
  const legFault = LEG_FAULTS.includes(scenario)
  const side = legFault ? faultSide : 'both'
  const series = useMemo(() => cycleSeries(scenario, side), [scenario, side])
  const dose = useMemo(() => cycleDose(scenario, side), [scenario, side])
  const goodDose = useMemo(() => cycleDose('good'), [])
  const matches = useMemo(() => matchForms(marks, FORMS.map((f) => f.id)), [marks])
  const dx = useMemo(() => ({ L: diagnose(session, 'L'), R: diagnose(session, 'R') }), [session])

  /** Selecting a form also picks the skate it best explains, so a one-sided problem shows on one skate. */
  const choose = (id: ScenarioId) => {
    setScenario(id)
    const m = matches.find((x) => x.id === id)
    if (LEG_FAULTS.includes(id)) setFaultSide(m?.side ?? markedSide(marks))
  }

  const scrub = (v: number) => {
    phaseRef.current = v
    setPlaying(false)
  }

  const topZones = useMemo(() => {
    const rows: { side: Side; zone: ZoneId; v: number; good: number }[] = []
    for (const side of SIDES) for (const [zone, v] of Object.entries(dose[side]) as [ZoneId, number][]) rows.push({ side, zone, v, good: goodDose[side][zone] })
    return rows.sort((a, b) => b.v - a.v).slice(0, 7)
  }, [dose, goodDose])
  const doseMax = Math.max(0.01, ...topZones.map((r) => r.v))

  return (
    <div className="m3">
      <section className="m3-stage" aria-label="3D skater">
        <div className="m3-host" ref={hostRef} />
        {failed && (
          <div className="m3-fallback">
            <p>The 3D view needs WebGL, which this browser or device has turned off. The data panel still works.</p>
          </div>
        )}
        <svg className="m3-lines" ref={linesRef} aria-hidden="true" data-hidden={!labels || undefined} />
        <div className="m3-labels" ref={overlayRef} aria-hidden="true" data-hidden={!labels || undefined}>
          {SIDES.map((s) => (
            <div key={`knee-${s}`} className="m3-label" data-anchor={`knee-${s}`} />
          ))}
          {SIDES.map((s) => (
            <div key={`skate-${s}`} className="m3-label m3-label-skate" data-anchor={`skate-${s}`} />
          ))}
          <div className="m3-label" data-anchor="trunk" />
          {SIDES.flatMap((s) =>
            marks[s].map((m) => (
              <div key={`mark-${s}-${m.zone}`} className="m3-label m3-label-mark" data-anchor={`mark-${s}-${m.zone}`} data-sev={m.severity}>
                <b>{s === 'L' ? 'L' : 'R'}</b> {ZONE_BY_ID[m.zone].name} · {m.severity}/3
              </div>
            )),
          )}
        </div>

        <div className="m3-views" role="group" aria-label="Camera">
          {VIEWS.map((v) => (
            <button key={v.id} type="button" className={`m3-chip${view === v.id ? ' is-on' : ''}`} aria-pressed={view === v.id} onClick={() => setView(v.id)}>
              {v.label}
            </button>
          ))}
        </div>
        <p className="m3-hint">Drag to orbit · scroll or pinch to zoom</p>

        <div className="m3-timeline">
          <button type="button" className="m3-play" onClick={() => setPlaying((p) => !p)} aria-label={playing ? 'Pause' : 'Play'}>
            {playing ? (
              <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                <rect x="5" y="4" width="3.5" height="12" rx="1" fill="currentColor" />
                <rect x="11.5" y="4" width="3.5" height="12" rx="1" fill="currentColor" />
              </svg>
            ) : (
              <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
                <path d="M6 4l10 6-10 6z" fill="currentColor" />
              </svg>
            )}
          </button>
          <div className="m3-scrub">
            <PhaseStrip scenario={scenario} />
            <StrideSlider live={live} onScrub={scrub} />
          </div>
          <div className="m3-speed" role="radiogroup" aria-label="Speed">
            {SPEEDS.map((s) => (
              <button key={s} type="button" role="radio" aria-checked={speed === s} className={`m3-chip${speed === s ? ' is-on' : ''}`} onClick={() => setSpeed(s)}>
                {s}×
              </button>
            ))}
          </div>
        </div>
      </section>

      <aside className="m3-panel" aria-label="Form and load data">
        <section>
          <h2 className="h-section m3-h">Form</h2>
          <div className="m3-forms" role="radiogroup" aria-label="Skating form">
            {FORMS.map((f) => {
              const match = matches.find((m) => m.id === f.id)
              return (
                <button
                  key={f.id}
                  type="button"
                  role="radio"
                  aria-checked={scenario === f.id}
                  className={`m3-form${scenario === f.id ? ' is-on' : ''}`}
                  onClick={() => choose(f.id)}
                >
                  <span className="m3-form-name">{f.name}</span>
                  {match && match.score >= 0.15 && (
                    <span className="m3-form-match">
                      {Math.round(match.score * 100)}% match{match.side !== 'both' ? ` · ${match.side === 'L' ? 'left' : 'right'}` : ''}
                    </span>
                  )}
                </button>
              )
            })}
          </div>
          {legFault && (
            <div className="m3-side">
              <span className="m3-side-label">Show it on</span>
              <div className="m3-speed" role="radiogroup" aria-label="Which skate">
                {(['L', 'R', 'both'] as FaultSide[]).map((s) => (
                  <button key={s} type="button" role="radio" aria-checked={faultSide === s} className={`m3-chip${faultSide === s ? ' is-on' : ''}`} onClick={() => setFaultSide(s)}>
                    {s === 'L' ? 'Left skate' : s === 'R' ? 'Right skate' : 'Both'}
                  </button>
                ))}
              </div>
            </div>
          )}
          <p className="m3-looks">{form.looks}</p>
          <p className="m3-cue">{form.cue}</p>
          {boot.kind === 'urban' && <p className="m3-sub">Shown with a speed-skating stroke, a little more upright. Urban skating usually stands taller still.</p>}
          <div className="m3-toggles">
            <div className="m3-speed" role="radiogroup" aria-label="Arms">
              {(['swing', 'back'] as const).map((a) => (
                <button key={a} type="button" role="radio" aria-checked={arms === a} className={`m3-chip${arms === a ? ' is-on' : ''}`} onClick={() => setArms(a)}>
                  {a === 'swing' ? 'Arms swing' : 'Hands on back'}
                </button>
              ))}
            </div>
            <button type="button" className={`m3-chip${labels ? ' is-on' : ''}`} aria-pressed={labels} onClick={() => setLabels((l) => !l)}>
              Data labels
            </button>
          </div>
        </section>

        <section>
          <h2 className="h-section m3-h">Live</h2>
          <LiveReadout live={live} series={series} />
        </section>

        <section>
          <h2 className="h-section m3-h">Pressure now</h2>
          <PressureMaps live={live} marks={marks} />
        </section>

        <section>
          <h2 className="h-section m3-h">Where this form loads the boot</h2>
          <p className="m3-sub">Average over one stride. The tick marks good form.</p>
          <ul className="m3-bars">
            {topZones.map((r) => (
              <li key={r.side + r.zone}>
                <span className="m3-bar-label">
                  <b>{r.side}</b> {ZONE_BY_ID[r.zone].name}
                </span>
                <span className="m3-bar-track">
                  <span className="m3-bar-fill" style={{ width: `${(r.v / doseMax) * 100}%` }} data-up={r.v - r.good > 0.05 || undefined} />
                  <span className="m3-bar-tick" style={{ left: `${Math.min(100, (r.good / doseMax) * 100)}%` }} />
                </span>
              </li>
            ))}
          </ul>
        </section>

        <section>
          <h2 className="h-section m3-h">Forms that would explain your marks</h2>
          {!matches.length ? (
            <div className="empty">
              <p>Mark where your skates hurt on the Fit bench, and this ranks which forms load those spots more than good form does.</p>
              {onOpenBench && (
                <button type="button" className="btn btn-quiet" onClick={onOpenBench}>
                  Go to the Fit bench
                </button>
              )}
            </div>
          ) : (
            <ol className="m3-matches">
              {matches.slice(0, 4).map((m) => {
                const f = FORM_BY_ID[m.id]
                const linked = SIDES.flatMap((s) => dx[s].reported.filter((r) => f.findings.includes(r.hyp.id)).map((r) => ({ s, r })))
                return (
                  <li key={m.id}>
                    <button type="button" className={`m3-match${scenario === m.id ? ' is-on' : ''}`} onClick={() => choose(m.id)}>
                      <span className="m3-match-head">
                        <span className="m3-match-name">
                          {f.name}
                          {m.side !== 'both' && <span className="m3-match-side"> · {m.side === 'L' ? 'left skate' : 'right skate'}</span>}
                        </span>
                        <span className="m3-match-pct">{Math.round(m.score * 100)}%</span>
                      </span>
                      <span className="m3-bar-track">
                        <span className="m3-bar-fill" style={{ width: `${Math.round(m.score * 100)}%` }} />
                      </span>
                      {m.spots.length > 0 && (
                        <span className="m3-match-spots">
                          Loads your {m.spots.slice(0, 3).map((sp) => `${sp.side === 'L' ? 'left' : 'right'} ${ZONE_BY_ID[sp.zone].name.toLowerCase()}`).join(', ')}
                        </span>
                      )}
                      {linked[0] && (
                        <span className="m3-match-dx">
                          Diagnosis agrees: {linked[0].r.hyp.title.toLowerCase()} ({linked[0].s === 'L' ? 'left' : 'right'})
                        </span>
                      )}
                    </button>
                  </li>
                )
              })}
            </ol>
          )}
        </section>

        <p className="fineprint">
          An illustrative model of the stroke and of where it loads the boot, built from the same fitting rules as the diagnosis. It
          is not motion capture or measured pressure.
        </p>
      </aside>
    </div>
  )
}

/* ---------------------------- live readouts ---------------------------- */

function StrideSlider({ live, onScrub }: { live: LiveStore; onScrub: (v: number) => void }) {
  const { pose: p } = useLive(live)
  return (
    <input
      type="range"
      min={0}
      max={1000}
      value={Math.round(p.t * 1000)}
      onChange={(e) => onScrub(Number(e.target.value) / 1000)}
      aria-label="Position in the stride"
      aria-valuetext={`Right leg ${p.legs.R.phase}, left leg ${p.legs.L.phase}`}
    />
  )
}

function LiveReadout({ live, series }: { live: LiveStore; series: ReturnType<typeof cycleSeries> }) {
  const { pose: p } = useLive(live)
  const edge = useMemo<[number[], number[]]>(() => [series.edgeL, series.edgeR], [series])
  const knee = useMemo<[number[], number[]]>(() => [series.kneeL, series.kneeR], [series])
  return (
    <>
      <table className="m3-metrics">
        <thead>
          <tr>
            <th scope="col" />
            <th scope="col">Left</th>
            <th scope="col">Right</th>
          </tr>
        </thead>
        <tbody>
          <tr>
            <th scope="row">Phase</th>
            {SIDES.map((s) => (
              <td key={s}>
                <span className={`m3-phase m3-phase-${phaseKey(p.legs[s].phase)}`}>{p.legs[s].phase}</span>
              </td>
            ))}
          </tr>
          <tr>
            <th scope="row">Knee</th>
            {SIDES.map((s) => (
              <td key={s}>{Math.round(p.legs[s].kneeAngle)}°</td>
            ))}
          </tr>
          <tr>
            <th scope="row">Edge</th>
            {SIDES.map((s) => (
              <td key={s}>{edgeText(p.legs[s].edge)}</td>
            ))}
          </tr>
          <tr>
            <th scope="row">Load</th>
            {SIDES.map((s) => (
              <td key={s}>{Math.round(p.legs[s].weight * 100)}%</td>
            ))}
          </tr>
        </tbody>
      </table>
      <Spark title="Edge angle over one stride" unit="°" series={edge} t={p.t} zero />
      <Spark title="Knee angle over one stride" unit="°" series={knee} t={p.t} />
    </>
  )
}

function PressureMaps({ live, marks }: { live: LiveStore; marks: Record<Side, { zone: ZoneId }[]> }) {
  const { loads } = useLive(live)
  const marked = useMemo(() => ({ L: marks.L.map((m) => m.zone), R: marks.R.map((m) => m.zone) }), [marks])
  return (
    <div className="m3-maps">
      {SIDES.map((s) => (
        <FootMap key={s} side={s} loads={loads[s]} marks={marked[s]} />
      ))}
    </div>
  )
}

/* ---------------------------- pieces ---------------------------- */

function phaseKey(p: LegPhase) {
  return p === 'Set-down' ? 'set' : p.toLowerCase()
}

function edgeText(deg: number) {
  const a = Math.round(Math.abs(deg))
  return a < 2 ? 'flat' : `${a}° ${deg > 0 ? 'in' : 'out'}`
}

function topMatch(session: SessionState): { id: ScenarioId; side: FaultSide } | undefined {
  const m = matchForms({ L: session.feet.L.marks, R: session.feet.R.marks }, FORMS.map((f) => f.id))
  return m[0] && m[0].score >= 0.2 ? { id: m[0].id, side: m[0].side } : undefined
}

/** The skate with marks, if only one has any. */
function markedSide(marks: Record<Side, unknown[]>): FaultSide {
  if (marks.L.length && !marks.R.length) return 'L'
  if (marks.R.length && !marks.L.length) return 'R'
  return 'both'
}

/** Phase bands for both legs across one stride. */
function PhaseStrip({ scenario }: { scenario: ScenarioId }) {
  const rows = useMemo(() => phaseBands(scenario), [scenario])
  return (
    <div className="m3-strip" aria-hidden="true">
      {rows.map(([s, bands]) => (
        <div key={s} className="m3-strip-row">
          <span className="m3-strip-side">{s}</span>
          <span className="m3-strip-track">
            {bands.map((b, i) => (
              <span key={i} className={`m3-band m3-phase-${phaseKey(b.phase)}`} style={{ left: `${b.from * 100}%`, width: `${(b.to - b.from) * 100}%` }} />
            ))}
          </span>
        </div>
      ))}
    </div>
  )
}

function phaseBands(scenario: ScenarioId) {
  const scn = SCENARIOS[scenario]
  const bands = (offset: number) => {
    const out: { from: number; to: number; phase: LegPhase }[] = []
    let cur = legPhase(scn, offset).phase
    let start = 0
    for (let i = 1; i <= 200; i++) {
      const t = i / 200
      const ph = legPhase(scn, t + offset).phase
      if (ph !== cur || i === 200) {
        out.push({ from: start, to: t, phase: cur })
        cur = ph
        start = t
      }
    }
    return out
  }
  return [
    ['R', bands(0)],
    ['L', bands(0.5)],
  ] as const
}

function Spark({ title, unit, series, t, zero }: { title: string; unit: string; series: [number[], number[]]; t: number; zero?: boolean }) {
  const W = 260
  const H = 58
  // The curves only change with the form; the cursor moves every update.
  const { lo, hi, zeroY, paths } = useMemo(() => {
    const all = [...series[0], ...series[1]]
    const lo = Math.min(...all, zero ? 0 : Infinity)
    const hi = Math.max(...all, zero ? 0 : -Infinity)
    const y = (v: number) => H - 6 - ((v - lo) / (hi - lo || 1)) * (H - 14)
    const path = (s: number[]) => s.map((v, i) => `${i ? 'L' : 'M'}${((i / (s.length - 1)) * W).toFixed(1)},${y(v).toFixed(1)}`).join('')
    return { lo, hi, zeroY: y(0), paths: [path(series[0]), path(series[1])] }
  }, [series, zero])
  return (
    <figure className="m3-spark">
      <figcaption>
        {title}
        <span className="m3-spark-key">
          <i className="k-l" /> left <i className="k-r" /> right
        </span>
      </figcaption>
      <svg viewBox={`0 0 ${W} ${H}`} role="img" aria-label={`${title}: ${Math.round(lo)} to ${Math.round(hi)}${unit}`}>
        {zero && <path d={`M0,${zeroY}H${W}`} stroke="var(--line-strong)" strokeWidth={1} strokeDasharray="3 3" />}
        <path d={paths[0]} fill="none" stroke="var(--text-3)" strokeWidth={1.6} />
        <path d={paths[1]} fill="none" stroke="var(--cobalt)" strokeWidth={1.8} />
        <path d={`M${t * W},2V${H - 2}`} stroke="var(--heat-2)" strokeWidth={1.4} />
        <text x={2} y={10} fontSize={9} fill="var(--text-3)" fontFamily="var(--font-data)">
          {Math.round(hi)}
          {unit}
        </text>
        <text x={2} y={H - 1} fontSize={9} fill="var(--text-3)" fontFamily="var(--font-data)">
          {Math.round(lo)}
          {unit}
        </text>
      </svg>
    </figure>
  )
}

/** Mini top-down foot with each spot coloured by its live load. Upper spots (cuff, Achilles) are drawn as rings. */
const MAP_POS: Record<ZoneId, [number, number]> = {
  'toe-tips': [0.96, -0.1],
  'toe-tops': [0.86, 0.06],
  met1: [0.72, -0.4],
  met5: [0.64, 0.4],
  ball: [0.7, 0],
  'met5-base': [0.45, 0.36],
  navicular: [0.37, -0.32],
  arch: [0.45, -0.12],
  instep: [0.52, 0.06],
  'med-malleolus': [0.2, -0.33],
  'lat-malleolus': [0.16, 0.34],
  'heel-back': [0.02, 0],
  'heel-sides': [0.09, -0.28],
  'heel-bottom': [0.13, 0.02],
  achilles: [-0.07, 0],
  'cuff-front': [0.29, 0.02],
  'cuff-inner': [0.17, -0.56],
  'cuff-outer': [0.17, 0.56],
}
const UPPER: ZoneId[] = ['toe-tops', 'instep', 'med-malleolus', 'lat-malleolus', 'achilles', 'cuff-front', 'cuff-inner', 'cuff-outer', 'heel-back']

function FootMap({ side, loads, marks }: { side: Side; loads: ZoneLoad; marks: ZoneId[] }) {
  const L = 200
  const W = 76
  const s = side === 'R' ? 1 : -1
  // Toe up; lateral to the right for the right foot.
  const map = (u: number, v: number): [number, number] => [60 + s * v * W, 225 - u * L]
  const outline = smoothClosedPath(footOutline(L, W), ([u, v]) => [60 + s * v, 225 - u])
  return (
    <figure className="m3-map">
      <svg viewBox="0 0 120 250" role="img" aria-label={`${side === 'R' ? 'Right' : 'Left'} foot pressure`}>
        <path d={outline} fill="var(--panel-2)" stroke="var(--line-strong)" strokeWidth={1} />
        {(Object.keys(MAP_POS) as ZoneId[]).map((z) => {
          const [x, y] = map(...MAP_POS[z])
          const v = loads[z]
          const color = v > 0.66 ? 'var(--heat-3)' : v > 0.33 ? 'var(--heat-2)' : 'var(--heat-1)'
          const upper = UPPER.includes(z)
          return (
            <g key={z}>
              {v > 0.03 &&
                (upper ? (
                  <circle cx={x} cy={y} r={4 + v * 7} fill="none" stroke={color} strokeWidth={2 + v * 2} opacity={0.35 + v * 0.65} />
                ) : (
                  <circle cx={x} cy={y} r={4 + v * 9} fill={color} opacity={0.25 + v * 0.7} />
                ))}
              {marks.includes(z) && <circle cx={x} cy={y} r={5.5} fill="none" stroke="var(--text)" strokeWidth={1.4} strokeDasharray="2 1.5" />}
            </g>
          )
        })}
      </svg>
      <figcaption>
        {side === 'R' ? 'Right' : 'Left'}
        <span className="m3-map-key">dashed = your marks</span>
      </figcaption>
    </figure>
  )
}

/* ---------------------------- overlay ---------------------------- */

const SVG_NS = 'http://www.w3.org/2000/svg'

/**
 * Positions the data labels and their leader lines every frame, touching the DOM as little
 * as possible: label text is written only when it changes, and labels are measured only when
 * their length changes (they're set in a monospace face); the stage size comes from a resize
 * observer; all leader lines and dots are four SVG paths. A playing frame costs no layout.
 */
function createOverlay() {
  const state = new WeakMap<HTMLElement, { text: string; len: number; w: number; h: number; opacity: string }>()
  let paths: Record<'line' | 'lineMark' | 'dot' | 'dotMark', SVGPathElement> | undefined
  let size: { w: number; h: number; top: number; bottom: number } | undefined
  let ro: ResizeObserver | undefined
  type Placed = { el: HTMLElement; a: Anchor; kind: string; dir: number; lx: number; ly: number; w: number; h: number }

  const stateOf = (el: HTMLElement) => {
    let st = state.get(el)
    if (!st) {
      st = { text: el.textContent ?? '', len: -1, w: 0, h: 0, opacity: el.style.opacity }
      state.set(el, st)
    }
    return st
  }
  const setOpacity = (el: HTMLElement, v: string) => {
    const st = stateOf(el)
    if (st.opacity === v) return
    el.style.opacity = v
    st.opacity = v
  }

  const positionLabels = (anchors: Anchor[], p: Pose, layer: HTMLDivElement | null, lines: SVGSVGElement | null) => {
    if (!layer || !lines) return
    if (!paths) {
      // A rebuilt scene starts a new overlay; drop whatever the previous one drew.
      const make = (cls: string) => {
        const el = document.createElementNS(SVG_NS, 'path')
        el.setAttribute('class', cls)
        return el
      }
      paths = { line: make('m3-leader'), lineMark: make('m3-leader is-mark'), dot: make('m3-dot'), dotMark: make('m3-dot is-mark') }
      lines.replaceChildren(paths.line, paths.lineMark, paths.dot, paths.dotMark)
    }
    if (!size) {
      size = { w: layer.clientWidth, h: layer.clientHeight, ...controlInsets(layer) }
      if (!ro) {
        // The stage's own controls change height with the text size, so watch them too.
        ro = new ResizeObserver(() => (size = undefined))
        ro.observe(layer)
        for (const el of layer.parentElement?.querySelectorAll('.m3-views, .m3-timeline') ?? []) ro.observe(el)
      }
    }
    const { w: W, h: H, top, bottom } = size
    const minY = (q: Placed) => q.h / 2 + top
    const maxY = (q: Placed) => H - q.h / 2 - bottom
    const byId = new Map(anchors.map((a) => [a.id, a]))
    // Labels sit outward from the middle of the skater so they don't cover the body.
    const kl = byId.get('knee-L')
    const kr = byId.get('knee-R')
    const cx = kl && kr ? (kl.x + kr.x) / 2 : (kl ?? kr)?.x ?? W / 2
    const placed: Placed[] = []
    const measure: Placed[] = []
    for (const el of layer.children as HTMLCollectionOf<HTMLElement>) {
      const id = el.dataset.anchor!
      const a = byId.get(id)
      if (!a || !a.visible) {
        setOpacity(el, '0')
        continue
      }
      const kind = id.split('-')[0]
      const dir = a.x >= cx ? 1 : -1
      let text: string | undefined
      if (kind === 'knee') text = `Knee ${Math.round(p.legs[id.endsWith('L') ? 'L' : 'R'].kneeAngle)}°`
      else if (kind === 'skate') {
        const leg = p.legs[id.endsWith('L') ? 'L' : 'R']
        text = `${leg.side} · ${edgeText(leg.edge)} · ${Math.round(leg.weight * 100)}%`
      } else if (kind === 'trunk') text = `Trunk ${Math.round(p.trunkDeg)}°`
      const st = stateOf(el)
      if (text === undefined) st.text = el.textContent ?? '' // mark labels: React owns the text
      else if (text !== st.text) {
        el.textContent = text
        st.text = text
      }
      const dx = dir * (kind === 'trunk' ? 0 : kind === 'mark' ? 64 : 44)
      const dy = kind === 'knee' ? -26 : kind === 'skate' ? 34 : kind === 'trunk' ? -34 : -44
      const q = { el, a, kind, dir, lx: a.x + dx, ly: a.y + dy, w: st.w, h: st.h }
      placed.push(q)
      if (st.len !== st.text.length) measure.push(q)
    }
    // Measure after all text writes, so a frame costs one layout at most (usually none).
    for (const q of measure) {
      const st = state.get(q.el)!
      st.w = q.w = q.el.offsetWidth || 90
      st.h = q.h = q.el.offsetHeight || 22
      st.len = st.text.length
    }
    // Keep every label inside the stage and clear of its controls.
    for (const q of placed) {
      if (q.kind === 'trunk') q.lx = Math.min(W - q.w / 2 - 6, Math.max(q.w / 2 + 6, q.lx))
      else if (q.dir > 0) q.lx = Math.min(W - q.w - 6, q.lx)
      else q.lx = Math.max(q.w + 6, q.lx)
      q.ly = Math.min(maxY(q), Math.max(minY(q), q.ly))
    }
    // Push apart labels that share any width (on a narrow stage that includes both sides): down
    // first, then back up from the bottom edge, so clamping never stacks two labels.
    const left = (q: Placed) => (q.kind === 'trunk' ? q.lx - q.w / 2 : q.dir < 0 ? q.lx - q.w : q.lx)
    const sharesWidth = (a: Placed, b: Placed) => left(a) < left(b) + b.w + 4 && left(b) < left(a) + a.w + 4
    const gap = (a: Placed, b: Placed) => (a.h + b.h) / 2 + 4
    placed.sort((a, b) => a.ly - b.ly)
    for (let i = 1; i < placed.length; i++)
      for (let j = 0; j < i; j++) if (sharesWidth(placed[i], placed[j])) placed[i].ly = Math.max(placed[i].ly, placed[j].ly + gap(placed[i], placed[j]))
    for (let i = placed.length - 1; i >= 0; i--) {
      placed[i].ly = Math.min(placed[i].ly, maxY(placed[i]))
      for (let k = i + 1; k < placed.length; k++) if (sharesWidth(placed[i], placed[k])) placed[i].ly = Math.min(placed[i].ly, placed[k].ly - gap(placed[i], placed[k]))
    }
    let line = ''
    let lineMark = ''
    let dot = ''
    let dotMark = ''
    for (const q of placed) {
      setOpacity(q.el, '1')
      const shift = q.kind === 'trunk' ? '-50%' : q.dir < 0 ? '-100%' : '0'
      q.el.style.transform = `translate(${q.lx}px, ${q.ly}px) translate(${shift}, -50%)`
      const ax = q.a.x.toFixed(1)
      const ay = q.a.y.toFixed(1)
      const seg = `M${ax} ${ay}L${q.lx.toFixed(1)} ${q.ly.toFixed(1)}`
      // A filled circle of radius 2.6 as two arcs.
      const circle = `M${(q.a.x - 2.6).toFixed(1)} ${ay}a2.6 2.6 0 1 0 5.2 0a2.6 2.6 0 1 0 -5.2 0`
      if (q.kind === 'mark') {
        lineMark += seg
        dotMark += circle
      } else {
        line += seg
        dot += circle
      }
    }
    paths.line.setAttribute('d', line)
    paths.lineMark.setAttribute('d', lineMark)
    paths.dot.setAttribute('d', dot)
    paths.dotMark.setAttribute('d', dotMark)
  }
  positionLabels.dispose = () => ro?.disconnect()
  return positionLabels
}

/**
 * How far the camera chips and the timeline reach into the label layer from its top and bottom
 * edges, plus a small margin. On phones they sit outside the 3D view, so only the margin remains.
 */
function controlInsets(layer: HTMLElement): { top: number; bottom: number } {
  const box = layer.getBoundingClientRect()
  const over = (sel: string) => {
    const r = layer.parentElement?.querySelector(sel)?.getBoundingClientRect()
    return r && r.height > 0 && r.bottom > box.top && r.top < box.bottom ? r : undefined
  }
  const views = over('.m3-views')
  const timeline = over('.m3-timeline')
  return { top: (views ? views.bottom - box.top : 0) + 8, bottom: (timeline ? box.bottom - timeline.top : 0) + 8 }
}

function hasWebGL(): boolean {
  try {
    const c = document.createElement('canvas')
    return !!(c.getContext('webgl2') || c.getContext('webgl'))
  } catch {
    return false
  }
}

/* ---------------------------- theme ---------------------------- */

function readColors(): SceneColors {
  const cs = getComputedStyle(document.documentElement)
  const v = (name: string) => cs.getPropertyValue(name).trim() || '#888888'
  return {
    bg: v('--m3-bg'),
    floor: v('--m3-floor'),
    grid: v('--m3-grid'),
    lane: v('--m3-lane'),
    body: v('--m3-body'),
    carbon: v('--m3-carbon'),
    frame: v('--m3-frame'),
    wheel: v('--m3-wheel'),
    hub: v('--m3-hub'),
    upper: v('--m3-upper'),
    fabric: v('--m3-fabric'),
    heat: [v('--heat-1'), v('--heat-2'), v('--heat-3')],
    cobalt: v('--cobalt'),
  }
}
