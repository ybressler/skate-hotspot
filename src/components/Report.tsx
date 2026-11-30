import { useState, type Dispatch } from 'react'
import { resolveQuestion } from '../domain/questions'
import type { SessionState, Side } from '../domain/types'
import { SOURCES } from '../engine/sources'
import { STAGE_LABEL, type Action as FixAction, type Confidence, type Diagnosis, type Finding, type Stage } from '../engine/types'
import { getAnswer, setAnswer } from '../state/answers'
import type { Action } from '../state/store'
import { MountGauge } from './MountGauge'
import { QuestionControl } from './QuestionControl'
import { summaryText } from '../engine/summary'

interface Props {
  session: SessionState
  side: Side
  dx: Diagnosis
  otherDx: Diagnosis
  dispatch: Dispatch<Action>
  onSwitchSide: () => void
}

const CONF_LABEL: Record<Confidence, string> = { strong: 'Very likely', likely: 'Likely', possible: 'Possible', weak: 'Unlikely' }
const sideName = (s: Side) => (s === 'R' ? 'right' : 'left')

export function Report({ session, side, dx, otherDx, dispatch, onSwitchSide }: Props) {
  const marks = session.feet[side].marks
  const [copied, setCopied] = useState<'idle' | 'ok' | 'fail'>('idle')
  const [recorded, setRecorded] = useState<string | undefined>()
  const apply = (a: FixAction) => {
    dispatch({ type: 'apply', side, step: a, at: new Date().toISOString() })
    setRecorded(
      a.frameDelta && (a.frameDelta.frontMm || a.frameDelta.rearMm)
        ? 'Recorded, and the frame position is updated. Redo the relaxed-ankle stand and glide tests, skate two sessions, then update your marks.'
        : 'Recorded. Skate two sessions, then update or remove your marks so the plan can move on.',
    )
  }

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(summaryText(session, [dx, otherDx]))
      setCopied('ok')
    } catch {
      setCopied('fail')
    }
    setTimeout(() => setCopied('idle'), 2400)
  }

  return (
    <div className="report">
      <header className="report-head">
        <div>
          <p className="eyebrow">{sideName(side)} skate</p>
          <Completeness value={dx.completeness} />
        </div>
        <button type="button" className="btn btn-quiet" onClick={copy} disabled={!dx.reported.length && !otherDx.reported.length}>
          {copied === 'ok' ? 'Copied' : copied === 'fail' ? 'Copy blocked' : 'Copy summary'}
        </button>
      </header>

      {recorded && (
        <div className="callout callout-ok" role="status">
          <span>{recorded}</span>
          <button type="button" className="icon-btn" aria-label="Dismiss" onClick={() => setRecorded(undefined)}>
            <svg viewBox="0 0 20 20" width="16" height="16" aria-hidden="true">
              <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
            </svg>
          </button>
        </div>
      )}

      {dx.redFlags.map((t) => (
        <div key={t} className="callout callout-danger" role="note">
          <b>See a clinician if this applies.</b> {t}
        </div>
      ))}

      {!marks.length ? (
        <Empty side={side} otherCount={session.feet[side === 'R' ? 'L' : 'R'].marks.length} onSwitchSide={onSwitchSide} />
      ) : !dx.reported.length ? (
        <div className="empty">
          <h2 className="empty-title">Nothing stands out yet</h2>
          <p>Your marks don’t point clearly to one cause. Add when each spot hurts and answer the questions below.</p>
        </div>
      ) : (
        <>
          {dx.next && (
            <NextChange
              step={dx.next}
              proposed={dx.proposedFrame}
              frame={session.feet[side].frame}
              onDone={() => apply(dx.next!.action)}
            />
          )}
          <h2 className="h-section">Likely causes</h2>
          <ol className="findings">
            {dx.reported.map((f, i) => (
              <FindingRow key={f.hyp.id} f={f} rank={i + 1} defaultOpen={i === 0} />
            ))}
          </ol>
        </>
      )}

      {dx.questions.length > 0 && (
        <section className="sharpen" aria-labelledby="sharpen-h">
          <h2 className="h-section" id="sharpen-h">
            Answer these to sharpen the diagnosis
          </h2>
          <div className="sharpen-list">
            {dx.questions.map((q) => {
              const def = resolveQuestion(q, session.skater)
              if (!def) return null
              return (
                <QuestionControl
                  key={q}
                  q={def}
                  value={getAnswer(session, side, q)}
                  onChange={(v) => setAnswer(dispatch, side, q, v)}
                  context={q.startsWith('foot.') ? `${sideName(side)} foot` : undefined}
                  compact
                />
              )
            })}
          </div>
        </section>
      )}

      {dx.plan.length > 1 && (
        <FullPlan dx={dx} onDone={apply} />
      )}

      {(session.log?.length ?? 0) > 0 && <ChangeLog log={session.log!} onClear={() => dispatch({ type: 'log/clear' })} />}

      <p className="fineprint">
        Same answers, same result: the diagnosis is rule-based, and each line shows the evidence behind it. It is a fitting aid, not
        medical advice. Not affiliated with Bont.
      </p>
    </div>
  )
}

function Completeness({ value }: { value: number }) {
  const pct = Math.round(value * 100)
  return (
    <div className="complete">
      <div className="complete-bar" role="meter" aria-valuemin={0} aria-valuemax={100} aria-valuenow={pct} aria-label="Detail available to the diagnosis">
        <span style={{ width: `${pct}%` }} />
      </div>
      <span className="complete-label">{pct}% of the key details answered</span>
    </div>
  )
}

function NextChange({
  step,
  proposed,
  frame,
  onDone,
}: {
  step: Diagnosis['plan'][number]
  proposed?: Diagnosis['proposedFrame']
  frame: SessionState['feet']['R']['frame']
  onDone: () => void
}) {
  const a = step.action
  return (
    <article className="next" aria-labelledby="next-title">
      <p className="eyebrow eyebrow-cobalt">
        Change this next · {STAGE_LABEL[a.stage].toLowerCase()}
      </p>
      <h2 className="next-title" id="next-title">
        {a.title}
      </h2>
      <p className="next-for">
        For: {step.from.hyp.title.toLowerCase()} <ConfPill c={step.from.confidence} />
      </p>
      {a.frameDelta && proposed && (a.frameDelta.frontMm || a.frameDelta.rearMm) ? (
        <div className="gauges gauges-tight">
          <MountGauge label="Front mount" value={frame.frontMm} proposed={proposed.frontMm} min={-12} max={6} />
          <MountGauge label="Rear mount" value={frame.rearMm} proposed={proposed.rearMm} min={-6} max={6} />
        </div>
      ) : null}
      <Steps action={a} />
      <div className="next-foot">
        <p className="next-rule">Make this one change, skate two sessions, then update your marks.</p>
        <button type="button" className="btn btn-primary" onClick={onDone}>
          I’ve made this change
        </button>
      </div>
    </article>
  )
}

function Steps({ action }: { action: FixAction }) {
  return (
    <>
      <ol className="steps">
        {action.steps.map((s) => (
          <li key={s}>{s}</li>
        ))}
      </ol>
      <div className="meta">
        <span className="tag">{action.reversible === 'yes' ? 'Reversible' : action.reversible === 'mostly' ? 'Mostly reversible' : 'Permanent'}</span>
        <span className="tag">{action.effort === 'minutes' ? 'Takes minutes' : action.effort === 'an hour' ? 'About an hour' : 'Shop visit'}</span>
      </div>
      {action.caution && <p className="caution">{action.caution}</p>}
    </>
  )
}

function ConfPill({ c }: { c: Confidence }) {
  return <span className={`conf conf-${c}`}>{CONF_LABEL[c]}</span>
}

function FindingRow({ f, rank, defaultOpen }: { f: Finding; rank: number; defaultOpen: boolean }) {
  const pct = Math.min(100, Math.max(6, (f.score / 10) * 100))
  return (
    <li className={`finding conf-row-${f.confidence}`}>
      <details open={defaultOpen}>
        <summary>
          <span className="finding-rank">{rank}</span>
          <span className="finding-main">
            <span className="finding-title">{f.hyp.title}</span>
            <span className="finding-meter" aria-hidden="true">
              <span style={{ width: `${pct}%` }} />
            </span>
          </span>
          <ConfPill c={f.confidence} />
        </summary>
        <div className="finding-body">
          <p className="why">{f.hyp.why}</p>
          <ul className="evidence">
            {f.evidence.map((e) => (
              <li key={e.text} className="ev-for">
                <Weight w={e.weight} />
                {e.text}
              </li>
            ))}
            {f.against.map((e) => (
              <li key={e.text} className="ev-against">
                <Weight w={e.weight} />
                {e.text}
              </li>
            ))}
            {f.offsetBy && (
              <li className="ev-against">
                <Weight w={-f.offsetBy.score / 2} />
                Partly offset by evidence for the opposite frame direction.
              </li>
            )}
          </ul>
          <p className="sources">
            {f.hyp.sources.map((k, i) => {
              const s = SOURCES[k]
              return (
                <span key={k}>
                  {i > 0 && ' · '}
                  {s.url ? (
                    <a href={s.url} target="_blank" rel="noreferrer">
                      {s.title}
                    </a>
                  ) : (
                    s.title
                  )}{' '}
                  <span className={`grade grade-${s.grade}`} title={gradeTitle(s.grade)}>
                    {s.grade}
                  </span>
                </span>
              )
            })}
          </p>
        </div>
      </details>
    </li>
  )
}

function Weight({ w }: { w: number }) {
  const n = Math.round(Math.abs(w))
  return (
    <span className={`w ${w >= 0 ? 'w-for' : 'w-against'}`} aria-label={`${w >= 0 ? 'supports' : 'counts against'}, weight ${Math.abs(w)}`}>
      {w >= 0 ? '+' : '−'}
      {n}
    </span>
  )
}

function FullPlan({ dx, onDone }: { dx: Diagnosis; onDone: (a: FixAction) => void }) {
  const byStage = new Map<Stage, Diagnosis['plan']>()
  for (const s of dx.plan) byStage.set(s.action.stage, [...(byStage.get(s.action.stage) ?? []), s])
  return (
    <section aria-labelledby="plan-h">
      <h2 className="h-section" id="plan-h">
        The full plan, in fitting order
      </h2>
      <ol className="plan">
        {[...byStage.entries()].map(([stage, steps]) => (
          <li key={stage} className="plan-stage">
            <p className="plan-stage-label">
              <span className="stage-n">{stage + 1}</span>
              {STAGE_LABEL[stage]}
            </p>
            <ul>
              {steps.map((s) => (
                <li key={s.action.id}>
                  <details className="plan-item">
                    <summary>
                      <span className="plan-title">{s.action.title}</span>
                      {s === dx.next && <span className="tag tag-cobalt">Next</span>}
                    </summary>
                    <div className="plan-body">
                      <p className="plan-for">For: {s.from.hyp.title.toLowerCase()}</p>
                      <Steps action={s.action} />
                      <button type="button" className="btn btn-quiet" onClick={() => onDone(s.action)}>
                        I’ve made this change
                      </button>
                    </div>
                  </details>
                </li>
              ))}
            </ul>
          </li>
        ))}
      </ol>
    </section>
  )
}

function ChangeLog({ log, onClear }: { log: NonNullable<SessionState['log']>; onClear: () => void }) {
  const fmt = new Intl.DateTimeFormat(undefined, { month: 'short', day: 'numeric' })
  return (
    <section aria-labelledby="log-h">
      <h2 className="h-section" id="log-h">
        Changes you’ve made
      </h2>
      <ol className="log">
        {[...log].reverse().map((e) => (
          <li key={e.at + e.actionId}>
            <time dateTime={e.at}>{fmt.format(new Date(e.at))}</time>
            <span className="log-side">{e.side === 'R' ? 'Right' : 'Left'}</span>
            <span>{e.title}</span>
          </li>
        ))}
      </ol>
      <button type="button" className="btn btn-quiet" onClick={onClear}>
        Clear the log
      </button>
    </section>
  )
}

function Empty({ side, otherCount, onSwitchSide }: { side: Side; otherCount: number; onSwitchSide: () => void }) {
  return (
    <div className="empty">
      <h2 className="empty-title">Where does the {sideName(side)} skate hurt?</h2>
      <p>Tap the spot on the drawing. Each mark asks what it feels like and when, and the plan builds from there.</p>
      {otherCount > 0 && (
        <button type="button" className="btn btn-quiet" onClick={onSwitchSide}>
          See the {side === 'R' ? 'left' : 'right'} skate ({otherCount} mark{otherCount > 1 ? 's' : ''})
        </button>
      )}
    </div>
  )
}

function gradeTitle(g: 'A' | 'B' | 'C') {
  return g === 'A'
    ? 'Manufacturer instruction, clinical reference or study'
    : g === 'B'
      ? 'Coach, skate shop or boot-fitting practice'
      : 'Forum report or reasoning from mechanics'
}
