import { Suspense, lazy, useCallback, useEffect, useMemo, useState } from 'react'
import { buildSkateModel } from './domain/model'
import { MAX_PINS, markName, pinCount, spotMark } from './domain/pins'
import type { PainMark, PinPoint, Side, ZoneId } from './domain/types'
import { diagnose } from './engine/engine'
import type { Diagnosis } from './engine/types'
import { BothSkates } from './components/BothSkates'
import { SkipLink } from './components/SkipLink'
import { MarkEditor } from './components/MarkEditor'
import { Report } from './components/Report'
import { SetupPanel } from './components/SetupPanel'
import { SkateSheet } from './components/SkateSheet'
import { newMarkId, useSession } from './state/store'
import { bootOf } from './domain/equipment'

type Pane = 'mark' | 'setup' | 'plan'
type View = 'bench' | 'motion' | 'contribute'

// The 3D lab pulls in three.js, so both secondary views load on demand.
const MotionLab = lazy(() => import('./motion/MotionLab'))
const ContributeView = lazy(() => import('./components/contribute/ContributeView'))

const VIEWS: { id: View; label: string }[] = [
  { id: 'bench', label: 'Fit bench' },
  { id: 'motion', label: 'Motion lab' },
  { id: 'contribute', label: 'Contribute' },
]

function viewFromHash(): View {
  const h = typeof location !== 'undefined' ? location.hash.slice(1) : ''
  return h === 'motion' || h === 'contribute' ? h : 'bench'
}

export default function App() {
  const { session, dispatch, startFresh, loadExample } = useSession()
  const [side, setSide] = useState<Side>('R')
  const [pane, setPane] = useState<Pane>('mark')
  const [view, setView] = useState<View>(viewFromHash)

  useEffect(() => {
    try {
      if (viewFromHash() !== view) history.replaceState(null, '', view === 'bench' ? location.pathname + location.search : `#${view}`)
    } catch {
      // Some embedded viewers block history changes; the view still switches.
    }
  }, [view])
  useEffect(() => {
    const onHash = () => setView(viewFromHash())
    window.addEventListener('hashchange', onHash)
    return () => window.removeEventListener('hashchange', onHash)
  }, [])
  /** Id of the mark whose details are open. */
  const [editing, setEditing] = useState<string | undefined>()
  const [removed, setRemoved] = useState<{ side: Side; mark: PainMark } | undefined>()

  const dx = useMemo(() => diagnose(session, side), [session, side])
  const otherSide: Side = side === 'R' ? 'L' : 'R'
  const otherDx = useMemo(() => diagnose(session, otherSide), [session, otherSide])
  const model = useMemo(() => buildSkateModel(session, side), [session, side])

  const marks = session.feet[side].marks
  const editingMark = editing ? marks.find((m) => m.id === editing) : undefined

  /** Tapping the selected mark again removes it (with Undo); tapping another selects that one. */
  const onMark = useCallback(
    (id: string) => {
      const existing = session.feet[side].marks.find((m) => m.id === id)
      setRemoved(undefined)
      if (!existing) return
      if (editing === id) {
        dispatch({ type: 'mark/remove', side, id })
        setRemoved({ side, mark: existing })
        setEditing(undefined)
        return
      }
      setEditing(id)
    },
    [dispatch, session.feet, side, editing],
  )

  /** One mark per spot: tapping a spot marks and selects it, or acts on its mark as above. */
  const onZone = useCallback(
    (zone: ZoneId) => {
      const existing = spotMark(session.feet[side].marks, zone)
      if (existing) return onMark(existing.id)
      setRemoved(undefined)
      const mark: PainMark = { id: newMarkId(), zone, sensation: 'pressure', severity: 2, moments: [], onset: 'minutes' }
      dispatch({ type: 'mark/upsert', side, mark })
      setEditing(mark.id)
    },
    [dispatch, session.feet, side, onMark],
  )

  /** A pin dropped in 3D: marked and selected like a spot, named after the spot nearest to it. */
  const onPin = useCallback(
    (pin: PinPoint, zone: ZoneId) => {
      if (pinCount(session.feet[side].marks) >= MAX_PINS) return
      setRemoved(undefined)
      const mark: PainMark = { id: newMarkId(), zone, pin, sensation: 'pressure', severity: 2, moments: [], onset: 'minutes' }
      dispatch({ type: 'mark/upsert', side, mark })
      setEditing(mark.id)
    },
    [dispatch, session.feet, side],
  )
  const closeEditor = useCallback(() => setEditing(undefined), [])

  // The Undo offer disappears after a few seconds.
  useEffect(() => {
    if (!removed) return
    const t = setTimeout(() => setRemoved(undefined), 6000)
    return () => clearTimeout(t)
  }, [removed])

  const switchSide = useCallback(
    (s: Side) => {
      setSide(s)
      closeEditor()
      setRemoved(undefined)
    },
    [closeEditor],
  )

  // Selecting a spot or switching panes changes neither the setup, the plan nor the summary.
  // Keeping their elements lets React skip those (large) subtrees on such updates.
  const setupPanel = useMemo(
    () => <SetupPanel session={session} side={side} model={model} proposed={dx.proposedFrame} dispatch={dispatch} />,
    [session, side, model, dx.proposedFrame, dispatch],
  )
  const countL = session.feet.L.marks.length
  const countR = session.feet.R.marks.length
  const bothSkates = useMemo(
    () => (
      <BothSkates
        side={side}
        dxs={{ [side]: dx, [otherSide]: otherDx } as Record<Side, Diagnosis>}
        counts={{ L: countL, R: countR }}
        onOpen={(s) => {
          switchSide(s)
          setPane('plan')
        }}
      />
    ),
    [side, otherSide, dx, otherDx, countL, countR, switchSide],
  )
  const report = useMemo(
    () => <Report session={session} side={side} dx={dx} otherDx={otherDx} dispatch={dispatch} onSwitchSide={() => switchSide(otherSide)} />,
    [session, side, dx, otherDx, dispatch, switchSide, otherSide],
  )

  return (
    <div className="app" data-pane={pane} data-view={view}>
      <SkipLink target="content" />
      <header className="masthead">
        <div className="brand">
          <svg className="brand-mark" viewBox="0 0 32 32" aria-hidden="true">
            <path d="M5 21c0-6.4 4.3-12 11-12 2.7 0 4.6 1 5.8 2.5l3.6 4.5c.7.9.5 2.1-.3 2.8l-1 .7H9c-2.2 0-4 .1-4 1.5Z" fill="currentColor" />
            <rect x="4" y="23.5" width="24" height="2.6" rx="1.3" fill="var(--cobalt)" />
            <circle cx="19.6" cy="13.6" r="3.4" fill="var(--heat-3)" />
          </svg>
          <div>
            <h1 className="wordmark">Skate Hotspot</h1>
            <p className="tagline">Fit diagnosis for {bootOf(session.skater).kind === 'urban' ? 'urban skates' : `the ${bootOf(session.skater).name}`}</p>
          </div>
        </div>

        <nav className="views" aria-label="Sections">
          {VIEWS.map((v) => (
            <button key={v.id} type="button" className={`view-btn${view === v.id ? ' is-on' : ''}`} aria-current={view === v.id ? 'page' : undefined} onClick={() => setView(v.id)}>
              {v.label}
            </button>
          ))}
        </nav>

        <div className="foot-toggle" role="radiogroup" aria-label="Which skate" hidden={view !== 'bench'}>
          {(['L', 'R'] as Side[]).map((s) => {
            const n = session.feet[s].marks.length
            return (
              <button
                key={s}
                type="button"
                role="radio"
                aria-checked={side === s}
                aria-label={`${s === 'L' ? 'Left' : 'Right'} skate, ${n} mark${n === 1 ? '' : 's'}`}
                className={`foot-btn${side === s ? ' is-on' : ''}`}
                onClick={() => switchSide(s)}
              >
                {s === 'L' ? 'Left' : 'Right'}
                {n > 0 && <span className="foot-count">{n}</span>}
              </button>
            )
          })}
        </div>
      </header>

      {session.isExample && view !== 'contribute' && (
        <div className="example-bar" role="status">
          <p>
            <b>Example fitting.</b> These marks and answers are a sample skater, not yours. Edit anything to make it your own, or start
            clean.
          </p>
          <button type="button" className="btn btn-primary" onClick={startFresh}>
            Start my own fitting
          </button>
        </div>
      )}

      {view === 'motion' && (
        <main id="content">
          <Suspense fallback={<p className="loading">Loading the 3D lab…</p>}>
            <MotionLab session={session} onOpenBench={() => setView('bench')} />
          </Suspense>
        </main>
      )}
      {view === 'contribute' && (
        <main id="content">
          <Suspense fallback={<p className="loading">Loading…</p>}>
            <ContributeView session={session} />
          </Suspense>
        </main>
      )}

      <main className="bench" id={view === 'bench' ? 'content' : undefined} hidden={view !== 'bench'}>
        <aside className="pane pane-setup" aria-label="Your skate and feet">
          <h2 className="pane-title">
            <span className="pane-n">2</span> Your skate &amp; feet
          </h2>
          {setupPanel}
          <div className="pane-foot">
            {!session.isExample && (
              <button type="button" className="btn btn-quiet" onClick={loadExample}>
                Show the example again
              </button>
            )}
            {!session.isExample && (
              <button type="button" className="btn btn-danger-quiet" onClick={startFresh}>
                Clear everything
              </button>
            )}
          </div>
        </aside>

        <section className="pane pane-mark" aria-label="Mark where it hurts">
          <h2 className="pane-title">
            <span className="pane-n">1</span> Mark where it hurts
          </h2>
          <SkateSheet
            side={side}
            model={model}
            answers={session.feet[side].answers}
            proposed={dx.proposedFrame}
            marks={marks}
            selected={editing}
            onZone={onZone}
            onMark={onMark}
            onPin={onPin}
            onDeselect={closeEditor}
            editor={
              editingMark && (
                <MarkEditor
                  mark={editingMark}
                  sideLabel={side === 'R' ? 'Right' : 'Left'}
                  onChange={(m) => dispatch({ type: 'mark/upsert', side, mark: m })}
                  onRemove={() => {
                    dispatch({ type: 'mark/remove', side, id: editingMark.id })
                    setRemoved({ side, mark: editingMark })
                    closeEditor()
                  }}
                  onClose={closeEditor}
                />
              )
            }
            notice={
              removed?.side === side && (
                <div className="undo" role="status">
                  <span>
                    Removed <b>{markName(removed.mark)}</b>
                  </span>
                  <button
                    type="button"
                    className="btn btn-quiet"
                    onClick={() => {
                      dispatch({ type: 'mark/upsert', side: removed.side, mark: removed.mark })
                      setRemoved(undefined)
                    }}
                  >
                    Undo
                  </button>
                </div>
              )
            }
          />
          {bothSkates}
        </section>

        <section className="pane pane-plan" aria-label="Fix plan">
          <h2 className="pane-title">
            <span className="pane-n">3</span> Fix plan
          </h2>
          {report}
        </section>
      </main>

      <nav className="tabbar" aria-label="Steps" hidden={view !== 'bench'}>
        {(
          [
            ['mark', '1', 'Mark'],
            ['setup', '2', 'Details'],
            ['plan', '3', 'Fix plan'],
          ] as const
        ).map(([id, n, label]) => (
          <button key={id} type="button" className={`tabbar-btn${pane === id ? ' is-on' : ''}`} aria-current={pane === id ? 'page' : undefined} onClick={() => setPane(id)}>
            <span className="tabbar-n">{n}</span>
            {label}
            {id === 'plan' && dx.reported.length > 0 && <span className="tabbar-dot" aria-label={`${dx.reported.length} findings`} />}
          </button>
        ))}
      </nav>
    </div>
  )
}
