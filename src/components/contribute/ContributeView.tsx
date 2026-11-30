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
import type { SessionState } from '../../domain/types'
import { ZONE_BY_ID } from '../../domain/zones'
import { CollectedData } from './CollectedData'
import { findingTitle, SENSATION_LABEL, sideName } from './labels'
import { MyContributions } from './MyContributions'
import { OutcomeChips } from './OutcomeChips'
import './contribute.css'

const NO_CONSENT = { shareAnonymously: false, ageOver16: false, notMedical: false }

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
  const [consent, setConsent] = useState(NO_CONSENT)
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
    () => buildSubmission(session, { causes, note, outcomes, consent, now }),
    [session, causes, note, outcomes, consent, now],
  )
  const checked = useMemo(() => validateSubmission(preview), [preview])
  const scrubbed = useMemo(() => scrubNote(note.trim()), [note])

  const markCount = session.feet.L.marks.length + session.feet.R.marks.length
  const consented = consent.shareAnonymously && consent.ageOver16 && consent.notMedical
  const blocker = !markCount
    ? 'Mark at least one spot on the Fit bench first.'
    : store?.readOnlyReason
      ? store.readOnlyReason
      : !consented
        ? 'Tick the three boxes above to share.'
        : !checked.ok
          ? `Something in your fitting can’t be shared yet: ${checked.errors[0]}`
          : undefined

  const onSubmit = async () => {
    if (!store || blocker || !checked.ok) return
    setSubmit({ kind: 'saving' })
    try {
      const { id } = await store.submit(checked.value)
      setSubmit({ kind: 'done', id })
      setCauses([])
      setNote('')
      setOutcomes({})
      setConsent(NO_CONSENT)
      loadMine(store)
      loadAll(store)
    } catch (e) {
      setSubmit({ kind: 'error', message: e instanceof StoreError ? e.message : 'The contribution wasn’t saved. Try again in a moment.' })
    }
  }

  const log = session.log ?? []

  return (
    <div className="contrib">
      <header className="contrib-head">
        <p className="eyebrow">Contribute</p>
        <h1 className="contrib-title">Share where it hurts, and why</h1>
        <p className="contrib-lede">
          Every rule in the fix plan comes from manufacturers, coaches and boot fitters. None of it has been checked against how
          real skaters’ pain responds. Your marks, your guess at the cause, and above all whether a change helped, are what can
          test those rules and tune their weights.
        </p>
        <div className="contrib-status">
          {store ? (
            <span className={`pill ${store.kind === 'local' ? 'pill-warn' : 'pill-ok'}`}>{store.label}</span>
          ) : (
            <span className="pill pill-warn">{slow ? 'Still connecting. You can fill in the form meanwhile.' : 'Connecting…'}</span>
          )}
        </div>
      </header>

      <div className="contrib-grid">
        <div className="contrib-main">
          <section className="contrib-card" aria-labelledby="c-where">
            <h2 className="h-section" id="c-where">
              Where it hurts
            </h2>
            {markCount === 0 ? (
              <div className="empty">
                <h3 className="empty-title">No pain marked yet</h3>
                <p>Mark at least one spot on the Fit bench first. Your marks and answers there are what gets shared.</p>
              </div>
            ) : (
              <>
                <div className="contrib-feet">
                  {(['L', 'R'] as const).map((side) => {
                    const marks = session.feet[side].marks
                    const top = preview.feet[side].diagnosis.topFindings[0]
                    return (
                      <div key={side} className="contrib-foot">
                        <p className="contrib-foot-name">{sideName(side)} skate</p>
                        {marks.length === 0 ? (
                          <p className="note">No marks</p>
                        ) : (
                          <>
                            <ul className="contrib-marks">
                              {marks.map((m) => (
                                <li key={m.id}>
                                  <span className="contrib-sev" data-sev={m.severity} aria-hidden="true" />
                                  {ZONE_BY_ID[m.zone].name}
                                  <span className="contrib-mark-meta">
                                    {SENSATION_LABEL[m.sensation]} · {m.severity}/3
                                  </span>
                                </li>
                              ))}
                            </ul>
                            <p className="note">Most likely: {top ? findingTitle(top.id) : 'nothing stands out yet'}</p>
                          </>
                        )}
                      </div>
                    )
                  })}
                </div>
                <p className="fineprint">If something here is wrong, fix it on the Fit bench. This page shares exactly what the bench shows.</p>
              </>
            )}
          </section>

          <section className="contrib-card" aria-labelledby="c-why">
            <h2 className="h-section" id="c-why">
              Why do you think it hurts?
            </h2>
            <div className="q">
              <span className="q-label" id="c-causes">
                Your best guess
              </span>
              <span className="q-help">Pick any that apply. It’s fine to disagree with the fix plan.</span>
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
                What you think is going on, what you’ve tried, how long it lasts. Don’t include your name or contact details.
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

          <section className="contrib-card" aria-labelledby="c-outcomes">
            <h2 className="h-section" id="c-outcomes">
              Did the changes help?
            </h2>
            {log.length === 0 ? (
              <p className="note">
                You haven’t logged any changes yet. After you use “I’ve made this change” on the Fit bench and skate a couple of
                sessions, you can add outcomes here or to a contribution you’ve already shared.
              </p>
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

          <section className="contrib-card" aria-labelledby="c-consent">
            <h2 className="h-section" id="c-consent">
              Share it
            </h2>
            <p className="note">
              {store?.kind === 'http'
                ? 'Your contribution is stored without your name or email, linked to a random id kept in this browser so only you can change or delete it from here. The site owner can read it. Measurements are rounded and dates are kept to the month.'
                : 'Your contribution is stored without your name or email, linked to an opaque account id so only you can change or delete it. The owner of this page can read it. Measurements are rounded and dates are kept to the month.'}
            </p>
            <div className="contrib-checks">
              <Check id="c-anon" checked={consent.shareAnonymously} onChange={(v) => setConsent((c) => ({ ...c, shareAnonymously: v }))}>
                Share my marks and answers without my name or email
              </Check>
              <Check id="c-age" checked={consent.ageOver16} onChange={(v) => setConsent((c) => ({ ...c, ageOver16: v }))}>
                I’m 16 or older
              </Check>
              <Check id="c-med" checked={consent.notMedical} onChange={(v) => setConsent((c) => ({ ...c, notMedical: v }))}>
                I understand this is a fitting aid, not medical advice
              </Check>
            </div>
            <div className="contrib-submit">
              <button type="button" className="btn btn-primary" onClick={onSubmit} disabled={!store || !!blocker || submit.kind === 'saving'}>
                {submit.kind === 'saving' ? 'Sharing…' : 'Share my contribution'}
              </button>
              {blocker && submit.kind !== 'done' && <span className="note">{blocker}</span>}
            </div>
            <div aria-live="polite">
              {submit.kind === 'done' && (
                <div className="callout callout-ok" role="status">
                  <span>
                    Saved. Thanks for contributing. Reference <span className="contrib-ref">{submit.id}</span>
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
        </div>

        <aside className="contrib-side">
          <section className="contrib-card" aria-labelledby="c-sent">
            <h2 className="h-section" id="c-sent">
              What gets shared
            </h2>
            <ul className="contrib-facts">
              <li>Your pain marks: spot, feel, severity and timing</li>
              <li>Boot size, setup answers and skate tests</li>
              <li>Foot length and width, rounded to 5 mm and 2 mm</li>
              <li>The fix plan’s findings and the rule version</li>
              <li>Your guess at the cause, your note, and outcomes</li>
            </ul>
            <p className="note">Never: your name, email, exact dates, location or device.</p>
            <details className="contrib-json">
              <summary>Exactly what gets sent</summary>
              <pre>{JSON.stringify(checked.ok ? checked.value : preview, null, 2)}</pre>
            </details>
          </section>

          {(store?.kind === 'http' || COUNTS_VISITS) && (
            <section className="contrib-card" aria-labelledby="c-privacy">
              <h2 className="h-section" id="c-privacy">
                Privacy
              </h2>
              <ul className="contrib-facts">
                {store?.kind === 'http' && (
                  <>
                    <li>Contributions go to a database the site owner runs on Cloudflare, and only the owner reads them.</li>
                    <li>No account, name or email. This browser keeps a random id so you can see and delete your own entries.</li>
                    <li>Your IP address isn’t stored. It is only used, scrambled with a key that changes daily, to slow down floods.</li>
                    <li>To withdraw an entry, delete it in the list below. Clearing this site’s data loses the link to your entries.</li>
                  </>
                )}
                {COUNTS_VISITS && <li>Visits are counted anonymously by Cloudflare Web Analytics, with no cookies and no personal data.</li>}
              </ul>
            </section>
          )}

          <section className="contrib-card" aria-labelledby="c-mine">
            <h2 className="h-section" id="c-mine">
              Your contributions
            </h2>
            {store ? (
              <MyContributions store={store} session={session} entries={mine} error={mineError} onChanged={() => loadMine(store)} />
            ) : (
              <p className="note">Connecting…</p>
            )}
          </section>
        </aside>

        {store?.canReadAll && <CollectedData store={store} entries={all} error={allError} onReload={() => loadAll(store)} />}
      </div>
    </div>
  )
}

function mineMessage(e: unknown) {
  return e instanceof StoreError ? e.message : 'Your contributions couldn’t be loaded. Try again in a moment.'
}

function allMessage(e: unknown) {
  return e instanceof StoreError ? e.message : 'The collected data couldn’t be loaded. Try again in a moment.'
}

function Check({ id, checked, onChange, children }: { id: string; checked: boolean; onChange: (v: boolean) => void; children: React.ReactNode }) {
  return (
    <label className="contrib-check" htmlFor={id}>
      <input id={id} type="checkbox" checked={checked} onChange={(e) => onChange(e.target.checked)} />
      <span>{children}</span>
    </label>
  )
}
