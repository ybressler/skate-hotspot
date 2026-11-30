import { Suspense, lazy, useEffect, useRef, useSyncExternalStore, useState, type ReactNode } from 'react'
import type { SkateModel } from '../domain/model'
import { markInView, markName, spotMark } from '../domain/pins'
import type { FootAnswers, FramePosition, PainMark, PinPoint, Side, ZoneId } from '../domain/types'
import { ZONES, ZONE_BY_ID, type ViewId } from '../domain/zones'
import { PlanView } from './drawing/PlanView'
import { RearView } from './drawing/RearView'
import { SideView } from './drawing/SideView'

// three.js is large, so the 3D view loads on demand; the drawing shows until it arrives.
const Skate3D = lazy(() => import('./Skate3D'))

/**
 * True once the page has painted and the browser has a quiet moment (or after a short
 * wait at most). The 3D view and its download start then, so the drawing is the first
 * paint and taps on it aren't held up by three.js starting.
 */
let settled = false
function useSettled(wanted: boolean): boolean {
  const [ready, setReady] = useState(settled)
  useEffect(() => {
    if (!wanted || ready) return
    let idle = 0
    let timer = 0
    const done = () => {
      settled = true
      setReady(true)
    }
    const frame = requestAnimationFrame(() => {
      // Safari has no requestIdleCallback.
      if (typeof window.requestIdleCallback === 'function') idle = window.requestIdleCallback(done, { timeout: 1200 })
      else timer = window.setTimeout(done, 200)
    })
    return () => {
      cancelAnimationFrame(frame)
      if (idle) window.cancelIdleCallback(idle)
      clearTimeout(timer)
    }
  }, [wanted, ready])
  return ready
}

type Mode = '3d' | 'drawing'
const MODE_KEY = 'skate-hotspot/sheet-mode'
function initialMode(): Mode {
  try {
    const saved = localStorage.getItem(MODE_KEY)
    if (saved === '3d' || saved === 'drawing') return saved
  } catch {
    // Storage unavailable: fall through to the default.
  }
  try {
    const c = document.createElement('canvas')
    return c.getContext('webgl2') || c.getContext('webgl') ? '3d' : 'drawing'
  } catch {
    return 'drawing'
  }
}

const VIEWS: { id: ViewId; label: string }[] = [
  { id: 'plan', label: 'Top' },
  { id: 'medial', label: 'Inside' },
  { id: 'lateral', label: 'Outside' },
  { id: 'rear', label: 'Rear' },
]

interface Props {
  side: Side
  model: SkateModel
  answers: FootAnswers
  proposed?: FramePosition
  marks: PainMark[]
  /** Id of the selected mark. */
  selected?: string
  onZone: (z: ZoneId) => void
  /** A pin was tapped. */
  onMark: (id: string) => void
  /** A pin was dropped in 3D. */
  onPin: (pin: PinPoint, zone: ZoneId) => void
  /** Clicking empty drawing space clears the selection. */
  onDeselect: () => void
  /** Details for the selected spot, shown right under the drawing so the spot stays visible and tappable. */
  editor?: ReactNode
  /** Short-lived message in the same place, e.g. "Removed … Undo". */
  notice?: ReactNode
}

export function SkateSheet({ side, model, answers, proposed, marks, selected, onZone, onMark, onPin, onDeselect, editor, notice }: Props) {
  const [view, setView] = useState<ViewId>('plan')
  const [mode, setModeState] = useState<Mode>(initialMode)
  const setMode = (m: Mode) => {
    setModeState(m)
    try {
      localStorage.setItem(MODE_KEY, m)
    } catch {
      // Remembering the choice is a convenience only.
    }
  }
  const show3d = useSettled(mode === '3d') && mode === '3d'
  // Once shown, the 3D view stays mounted (hidden) while the drawing is up, so switching
  // back is instant instead of rebuilding the renderer, lights and shaders.
  const [kept3d, setKept3d] = useState(false)
  if (show3d && !kept3d) setKept3d(true)
  const [listOpen, setListOpen] = useState(false)
  const mainRef = useRef<HTMLDivElement>(null)
  const editorRef = useRef<HTMLDivElement>(null)

  // Bring the details into view without scrolling the drawing (and the selected spot) off screen.
  useEffect(() => {
    if (!selected || !editorRef.current || !mainRef.current) return
    const ed = editorRef.current.getBoundingClientRect()
    const dr = mainRef.current.getBoundingClientRect()
    const visible = Math.min(ed.height, window.innerHeight * 0.55)
    const want = ed.top + visible - (window.innerHeight - 16)
    const delta = Math.min(want, dr.top - 8)
    if (delta > 0) {
      const smooth = !window.matchMedia('(prefers-reduced-motion: reduce)').matches
      window.scrollBy({ top: delta, behavior: smooth ? 'smooth' : 'auto' })
    }
  }, [selected])

  const narrow = useNarrow()
  const render = (v: ViewId, compact: boolean) => {
    const common = {
      model,
      marks,
      marking: !compact,
      selected: compact ? undefined : selected,
      onZone: compact ? undefined : onZone,
      onMark: compact ? undefined : onMark,
      compact,
      tight: narrow && !compact,
    }
    if (v === 'plan') return <PlanView {...common} proposed={proposed} />
    if (v === 'rear') return <RearView {...common} answers={answers} proposed={proposed} />
    return <SideView {...common} face={v} />
  }

  const countIn = (v: ViewId) => marks.filter((m) => markInView(m, v)).length
  const hidden = marks.filter((m) => !markInView(m, view))
  const selectedMark = selected ? marks.find((m) => m.id === selected) : undefined

  return (
    <section className="sheet" aria-label={`${side === 'R' ? 'Right' : 'Left'} skate drawing`}>
      <div className="sheet-bar">
        <div className="tabs" role="tablist" aria-label="View">
          {VIEWS.map((v) => (
            <button
              key={v.id}
              role="tab"
              type="button"
              id={`tab-${v.id}`}
              aria-selected={view === v.id}
              aria-controls="sheet-main"
              className={`tab${view === v.id ? ' is-on' : ''}`}
              onClick={() => setView(v.id)}
            >
              {v.label}
              {countIn(v.id) > 0 && <span className="tab-count">{countIn(v.id)}</span>}
            </button>
          ))}
        </div>
        <div className="sheet-mode" role="radiogroup" aria-label="Show as">
          {(['3d', 'drawing'] as Mode[]).map((m) => (
            <button key={m} type="button" role="radio" aria-checked={mode === m} className={`tab${mode === m ? ' is-on' : ''}`} onClick={() => setMode(m)}>
              {m === '3d' ? '3D' : 'Drawing'}
            </button>
          ))}
        </div>
        <p className="sheet-hint">
          {selectedMark ? `Tap the ${selectedMark.pin ? 'pin' : 'spot'} again to remove it` : mode === '3d' ? 'Tap a spot, or drop a pin' : 'Tap a spot to mark it'}
        </p>
      </div>

      <div
        ref={mainRef}
        className={`sheet-main${mode === '3d' ? ' is-3d' : ''}`}
        id="sheet-main"
        role="tabpanel"
        aria-labelledby={`tab-${view}`}
        onClick={(e) => {
          // The 3D view handles its own background clicks (so orbit drags don't deselect).
          if (mode === 'drawing' && !(e.target as Element).closest('.dw-zone.is-interactive')) onDeselect()
        }}
      >
        {kept3d && (
          <Suspense fallback={mode === '3d' && render(view, false)}>
            <Skate3D
              active={mode === '3d'}
              model={model}
              wheels={model.layout.setup}
              marks={marks}
              selected={selected}
              view={view}
              onZone={onZone}
              onMark={onMark}
              onPin={onPin}
              onDeselect={onDeselect}
            />
          </Suspense>
        )}
        {(!kept3d || mode === 'drawing') && render(view, false)}
      </div>

      {(editor || notice) && (
        <div ref={editorRef} className="sheet-detail">
          {editor ?? notice}
        </div>
      )}

      {hidden.length > 0 && (
        <p className="sheet-note">
          {hidden.map(markName).join(', ')} {hidden.length === 1 ? 'is' : 'are'} marked in another view.
        </p>
      )}

      <div className="thumbs" aria-label="Other views" hidden={mode === '3d'}>
        {VIEWS.filter((v) => v.id !== view).map((v) => (
          <button key={v.id} type="button" className="thumb" onClick={() => setView(v.id)} aria-label={`Show ${v.label.toLowerCase()} view`}>
            {render(v.id, true)}
            <span className="thumb-label">{v.label}</span>
          </button>
        ))}
      </div>

      <Legend />

      <div className="spot-list">
        <button type="button" className="btn btn-quiet" aria-expanded={listOpen} onClick={() => setListOpen((o) => !o)}>
          {listOpen ? 'Hide the list of spots' : 'Pick a spot from a list'}
        </button>
        {listOpen && (
          <ul className="spot-grid">
            {ZONES.map((z) => {
              const m = spotMark(marks, z.id)
              const sel = !!m && selected === m.id
              return (
                <li key={z.id}>
                  <button
                    type="button"
                    className={`spot${m ? ' is-marked' : ''}${sel ? ' is-selected' : ''}`}
                    aria-expanded={sel}
                    data-sev={m?.severity}
                    onClick={() => onZone(z.id)}
                  >
                    <span className="spot-name">{z.name}</span>
                    <span className="spot-anatomy">{z.anatomy}</span>
                  </button>
                </li>
              )
            })}
            {marks
              .filter((m) => m.pin)
              .map((m) => (
                <li key={m.id}>
                  <button
                    type="button"
                    className={`spot is-marked is-pin${selected === m.id ? ' is-selected' : ''}`}
                    aria-expanded={selected === m.id}
                    data-sev={m.severity}
                    onClick={() => onMark(m.id)}
                  >
                    <span className="spot-name">{markName(m)}</span>
                    <span className="spot-anatomy">Your pin · counts as {ZONE_BY_ID[m.zone].name.toLowerCase()}</span>
                  </button>
                </li>
              ))}
          </ul>
        )}
      </div>
    </section>
  )
}

const NARROW = '(max-width: 600px)'
function useNarrow(): boolean {
  return useSyncExternalStore(
    (cb) => {
      const mq = window.matchMedia(NARROW)
      mq.addEventListener('change', cb)
      return () => mq.removeEventListener('change', cb)
    },
    () => window.matchMedia(NARROW).matches,
    () => false,
  )
}

function Legend() {
  return (
    <div className="legend" aria-label="Legend">
      <span className="lg">
        <i className="lg-dot" style={{ background: 'var(--heat-1)' }} />
        <i className="lg-dot" style={{ background: 'var(--heat-2)' }} />
        <i className="lg-dot" style={{ background: 'var(--heat-3)' }} />
        severity
      </span>
      <span className="lg">
        <i className="lg-ring" />
        numb
      </span>
      <span className="lg">
        <i className="lg-line" />
        frame line
      </span>
      <span className="lg">
        <i className="lg-line is-dashed" />
        proposed
      </span>
      <span className="lg">
        <i className="lg-axis" />
        foot axis
      </span>
      <span className="lg">
        <i className="lg-hatch" />
        foot wider than shell
      </span>
    </div>
  )
}
