import { useCallback, useEffect, useMemo, useState } from 'react'
import { buildSubmission } from '../../data/build'
import {
  CAUSES,
  CAUSE_LABEL,
  NOTE_MAX,
  outcomeKey,
  type Cause,
  type OutcomeResult,
  type StoredSubmission,
} from '../../data/schema'
import { connectStore, type ContributionStore } from '../../data/store'
import { StoreError } from '../../data/storeUtil'
import { scrubNote, validateSubmission } from '../../data/validate'
import { markName } from '../../domain/pins'
import type { SessionState } from '../../domain/types'
import { CollectedData } from './CollectedData'
import { findingTitle, SENSATION_LABEL, sideName } from './labels'
import { MyContributions } from './MyContributions'
import { OutcomeChips } from './OutcomeChips'
import './contribute.css'

/** The public build counts visits with Cloudflare Web Analytics when it has a site token. */
const COUNTS_VISITS = /^[0-9a-f]{32}$/.test(String(import.meta.env.VITE_CF_BEACON_TOKEN ?? ''))

type SubmitState = { kind: 'idle' } | { kind: 'saving' } | { kind: 'done'; id: string } | { kind: 'error'; message: string }

/** Share where it hurts and why, so the rules can be checked against real outcomes. */
export default function ContributeView({ session }: { session: SessionState }) {
  const [now] = useState(() => new Date())
  const [store, setStore] = useState<ContributionStore | null>(null)
  const [slow, setSlow] = useState(false)

  const [causes, setCauses] = useState<Cause[]>([])
  const [note, setNote] = useState('')
  const [outcomes, setOutcomes] = useState<Record<string, OutcomeResult>>({})
  // One box covers all three conditions recorded in the submission's consent.
  const [consented, setConsented] = useState(false)
  const [submit, setSubmit] = useState<SubmitState>({ kind: 'idle' })

  const [mine, setMine] = useState<StoredSubmission[] | null>(null)
  const [mineError, setMineError] = useState<string>()
  const [all, setAll] = useState<StoredSubmission[] | null>(null)
  const [allError, setAllError] = useState<string>()

  useEffect(() => {
    let alive = true
    const timer = setTimeout(() => alive && setSlow(true), 10_000)
    connectStore().then((s) => {
      clearTimeout(timer)
      if (alive) setStore(s)
    })
    return () => {
      alive = false
      clearTimeout(timer)
    }
  }, [])

  // Refreshes after an action. The first load happens in the effect below.
  const loadMine = useCallback((s: ContributionStore) => {
    setMineError(undefined)
    s.mine().then(setMine, (e: unknown) => setMineError(mineMessage(e)))
  }, [])
  const loadAll = useCallback((s: ContributionStore) => {
    if (!s.all) return
    setAllError(undefined)
    s.all().then(setAll, (e: unknown) => setAllError(allMessage(e)))
  }, [])

  useEffect(() => {
    if (!store) return
    let alive = true
    store.mine().then(
      (m) => alive && setMine(m),
      (e: unknown) => alive && setMineError(mineMessage(e)),
    )
    store.all?.().then(
      (a) => alive && setAll(a),
      (e: unknown) => alive && setAllError(allMessage(e)),
    )
    return () => {
      alive = false
    }
  }, [store])

  const preview = useMemo(
    () =>
      buildSubmission(session, {
        causes,
        note,
        outcomes,
        consent: { shareAnonymously: consented, ageOver16: consented, notMedical: consented },
        now,
      }),
    [session, causes, note, outcomes, consented, now],
  )
  const checked = useMemo(() => validateSubmission(preview), [preview])
  const scrubbed = useMemo(() => scrubNote(note.trim()), [note])

  const markCount = session.feet.L.marks.length + session.feet.R.marks.length
  const hasPins = [...session.feet.L.marks, ...session.feet.R.marks].some((m) => m.pin)
  // Not a blocker message: the button sits right under the box, so its disabled state says enough.
  const problem = store?.readOnlyReason ?? (markCount && consented && !checked.ok ? `Something in your fitting can’t be shared yet: ${checked.errors[0]}` : undefined)
  const canShare = !!store && markCount > 0 && consented && !store.readOnlyReason && checked.ok

  const onSubmit = async () => {
    if (!store || !canShare || !checked.ok) return
    setSubmit({ kind: 'saving' })
    try {
      const { id } = await store.submit(checked.value)
      setSubmit({ kind: 'done', id })
      setCauses([])
      setNote('')
      setOutcomes({})
      setConsented(false)
      loadMine(store)
      loadAll(store)
    } catch (e) {
      setSubmit({ kind: 'error', message: e instanceof StoreError ? e.message : 'The contribution wasn’t saved. Try again in a moment.' })
    }
  }

  const log = session.log ?? []
  const showMine = !!store && (!!mineError || !!mine?.length)

  return (
    <div className="contrib">
      <header className="contrib-head">
        <h1 className="contrib-title">Share where it hurts</h1>
        <p className="contrib-lede">Your marks, your guess at the cause and whether a change helped show which fixes actually work.</p>
      </header>

      <section className="contrib-step" aria-labelledby="c-where">
        <Heading n={1} id="c-where">
          Where it hurts
        </Heading>
        {markCount === 0 ? (
          <p className="contrib-quiet">
            No spots marked yet. <a href="#bench">Mark where it hurts on the Fit bench</a> first.
          </p>
        ) : (
          <>
            <dl className="contrib-where">
              {(['L', 'R'] as const).map((side) => {
                const marks = session.feet[side].marks
                const top = preview.feet[side].diagnosis.topFindings[0]
                return (
                  <div key={side} className="contrib-where-row">
                    <dt>{sideName(side)} skate</dt>
                    <dd>
                      {marks.length === 0 ? (
                        <span className="contrib-quiet">No marks</span>
                      ) : (
                        <>
                          <ul className="contrib-marks">
                            {marks.map((m) => (
                              <li key={m.id}>
                                <span className="contrib-sev" data-sev={m.severity} aria-hidden="true" />
                                {markName(m)}
                                <span className="contrib-mark-meta">
                                  {SENSATION_LABEL[m.sensation]}, {m.severity} of 3
                                </span>
                              </li>
                            ))}
                          </ul>
                          <p className="contrib-likely">Most likely: {top ? findingTitle(top.id) : 'nothing stands out yet'}</p>
                        </>
                      )}
                    </dd>
                  </div>
                )
              })}
            </dl>
            <a className="contrib-edit" href="#bench">
              Edit on the Fit bench
            </a>
          </>
        )}
      </section>

      <section className="contrib-step" aria-labelledby="c-why">
        <Heading n={2} id="c-why">
          Why do you think it hurts?
        </Heading>
        <div className="q">
          <span className="q-label" id="c-causes">
            Your best guess
          </span>
          <span className="q-help">Pick any. It’s fine to disagree with the fix plan.</span>
          <div className="chips" role="group" aria-labelledby="c-causes">
            {CAUSES.map((c) => {
              const on = causes.includes(c)
              return (
                <button
                  key={c}
                  type="button"
                  aria-pressed={on}
                  className={`chip${on ? ' is-on' : ''}`}
                  onClick={() => setCauses((cs) => (on ? cs.filter((x) => x !== c) : [...cs, c]))}
                >
                  {CAUSE_LABEL[c]}
                </button>
              )
            })}
          </div>
        </div>
        <div className="q">
          <label className="q-label" htmlFor="c-note">
            In your own words <span className="q-context">· optional</span>
          </label>
          <span className="q-help" id="c-note-help">
            What’s going on, what you’ve tried, how long it lasts. Leave out names and contact details.
          </span>
          <textarea
            id="c-note"
            className="contrib-textarea"
            maxLength={NOTE_MAX}
            rows={4}
            value={note}
            aria-describedby="c-note-help c-note-count"
            onChange={(e) => setNote(e.target.value)}
          />
          <div className="contrib-note-foot">
            <span id="c-note-count" className="contrib-count">
              {note.length}/{NOTE_MAX}
            </span>
            {scrubbed.removed > 0 && (
              <span className="note note-warn">
                {scrubbed.removed === 1 ? 'One contact detail' : `${scrubbed.removed} contact details`} will be replaced with
                “[removed]” before sharing.
              </span>
            )}
          </div>
        </div>
      </section>

      <section className="contrib-step" aria-labelledby="c-outcomes">
        <Heading n={3} id="c-outcomes">
          Did the changes help?
        </Heading>
        {log.length === 0 ? (
          <p className="contrib-quiet">No changes logged yet. Use “I’ve made this change” on the Fit bench, skate a couple of sessions, then come back to say how it went.</p>
        ) : (
          <div className="contrib-outcomes">
            {[...log].reverse().map((e) => {
              const key = outcomeKey(e)
              return (
                <OutcomeChips
                  key={key}
                  label={e.title}
                  detail={`${sideName(e.side)} skate`}
                  value={outcomes[key]}
                  onChange={(v) =>
                    setOutcomes((o) => {
                      const next = { ...o }
                      if (v) next[key] = v
                      else delete next[key]
                      return next
                    })
                  }
                />
              )
            })}
          </div>
        )}
      </section>

      <section className="contrib-step" aria-labelledby="c-share">
        <Heading n={4} id="c-share">
          Share
        </Heading>
        <label className="contrib-consent" htmlFor="c-consent">
          <input id="c-consent" type="checkbox" checked={consented} onChange={(e) => setConsented(e.target.checked)} />
          <span>Share this without my name or email. I’m 16 or older and understand this is a fitting aid, not medical advice.</span>
        </label>
        <div className="contrib-send">
          <button type="button" className="btn btn-primary" onClick={onSubmit} disabled={!canShare || submit.kind === 'saving'}>
            {submit.kind === 'saving' ? 'Sharing…' : 'Share my contribution'}
          </button>
          <div className="contrib-shared">
            <p>
              <b>Shared:</b> your marks, skate setup and answers, foot size, the fix plan’s findings and what you add here.
            </p>
            <p>
              <b>Never:</b> your name, email, exact dates, location or device.
            </p>
            <details className="contrib-details">
              <summary>What’s shared, exactly</summary>
              <div className="contrib-details-body">
                <ul className="contrib-facts">
                  {store?.kind === 'http' && (
                    <>
                      <li>Contributions go to a database the site owner runs on Cloudflare. Only the owner reads them.</li>
                      <li>There’s no account. This browser keeps a random id so you can see and delete your own entries; clearing this site’s data loses that link.</li>
                      <li>Your IP address isn’t stored. A scrambled version that changes daily is used only to slow down floods.</li>
                    </>
                  )}
                  {store?.kind === 'artifact-db' && (
                    <li>Contributions are saved to this page’s database, linked to an opaque account id so only you can change or delete them. The page owner can read them.</li>
                  )}
                  <li>Foot length is rounded to 5 mm and width to 2 mm. Dates are kept to the month.</li>
                  {hasPins && <li>Where a pin sits is rounded to a hundredth of the foot’s length and width, and to the millimetre in height.</li>}
                  {store?.kind !== 'local' && <li>Delete an entry at any time under Your contributions.</li>}
                  {COUNTS_VISITS && <li>Visits are counted anonymously by Cloudflare Web Analytics, without cookies.</li>}
                </ul>
                <p className="contrib-json-label">The data that will be sent:</p>
                <pre className="contrib-json">{JSON.stringify(checked.ok ? checked.value : preview, null, 2)}</pre>
              </div>
            </details>
          </div>
        </div>
        {!store && <p className="contrib-quiet">{slow ? 'Still connecting. You can fill in the form meanwhile.' : 'Connecting…'}</p>}
        {store?.kind === 'local' && <p className="contrib-quiet">This copy of the site isn’t connected to a server, so contributions stay in this browser.</p>}
        {problem && <p className="note note-warn">{problem}</p>}
        <div className="contrib-live" aria-live="polite">
          {submit.kind === 'done' && (
            <div className="callout callout-ok" role="status">
              <span>
                Shared. Thanks for contributing. Reference <span className="contrib-ref">{submit.id}</span>
              </span>
            </div>
          )}
          {submit.kind === 'error' && (
            <div className="callout callout-danger" role="alert">
              {submit.message}
            </div>
          )}
        </div>
      </section>

      {showMine && store && (
        <section className="contrib-step" aria-labelledby="c-mine">
          <h2 className="contrib-h" id="c-mine">
            Your contributions
          </h2>
          <MyContributions store={store} session={session} entries={mine} error={mineError} onChanged={() => loadMine(store)} />
        </section>
      )}

      {store?.canReadAll && <CollectedData store={store} entries={all} error={allError} onReload={() => loadAll(store)} />}
    </div>
  )
}

function mineMessage(e: unknown) {
  return e instanceof StoreError ? e.message : 'Your contributions couldn’t be loaded. Try again in a moment.'
}

function allMessage(e: unknown) {
  return e instanceof StoreError ? e.message : 'The collected data couldn’t be loaded. Try again in a moment.'
}

/** A numbered step heading. The number is decoration; the heading's name is its text. */
function Heading({ n, id, children }: { n: number; id: string; children: React.ReactNode }) {
  return (
    <h2 className="contrib-h" id={id}>
      <span className="contrib-n" aria-hidden="true">
        {n}
      </span>
      {children}
    </h2>
  )
}
