import type { Dispatch } from 'react'
import { sizeRow } from '../domain/bont'
import { bootOf, euToFootMm } from '../domain/equipment'
import type { SkateModel } from '../domain/model'
import { resolveQuestion } from '../domain/questions'
import type { FramePosition, SessionState, Side } from '../domain/types'
import type { QuestionId } from '../engine/types'
import { getAnswer, setAnswer } from '../state/answers'
import type { Action } from '../state/store'
import { isAnswered } from '../engine/engine'
import { FrameControls } from './FrameControls'
import { QuestionControl } from './QuestionControl'

interface Props {
  session: SessionState
  side: Side
  model: SkateModel
  proposed?: FramePosition
  dispatch: Dispatch<Action>
}

const sideName = (s: Side) => (s === 'R' ? 'Right' : 'Left')

export function SetupPanel({ session, side, model, proposed, dispatch }: Props) {
  const boot = bootOf(session.skater)
  const sections: { id: string; title: string; perFoot?: boolean; qs: QuestionId[]; open?: boolean }[] = [
    {
      id: 'skate',
      title: boot.kind === 'urban' ? 'Your urban skates' : `Your ${boot.short}`,
      qs: ['skater.kind', 'skater.boot', 'skater.urbanMount', 'skater.bootSize', 'skater.wheels', 'skater.heatMolded', 'skater.sessions', 'skater.frameSet'],
      open: true,
    },
    { id: 'foot', title: `${sideName(side)} foot`, perFoot: true, qs: ['foot.lengthMm', 'foot.widthMm', 'foot.arch', 'foot.instep', 'foot.bumps', 'foot.toeRoom', 'foot.heelLift', 'foot.stretched'], open: true },
    { id: 'tests', title: `Skate tests · ${sideName(side).toLowerCase()}`, perFoot: true, qs: ['foot.balanceTip', 'foot.ankleRoll', 'foot.wear'] },
    { id: 'lacing', title: 'Lacing, insole and socks', qs: ['skater.lacing', 'skater.tension', 'skater.insole', 'skater.sock'] },
    { id: 'technique', title: 'Technique', qs: ['skater.level', 'skater.sitsBack', 'skater.toePush', 'skater.kneesIn', 'skater.toeGrip', 'skater.upright'] },
  ]
  const answered = (q: QuestionId) => isAnswered(q, session.skater, session.feet[side].answers)

  return (
    <div className="setup">
      {sections.map((sec) => {
        const qs = sec.qs.filter((q) => resolveQuestion(q, session.skater))
        const done = qs.filter(answered).length
        return (
          <details key={sec.id} className="section" open={sec.open}>
            <summary>
              <span className="section-title">{sec.title}</span>
              <span className={`count${done === qs.length ? ' is-done' : ''}`}>
                {done}/{qs.length}
              </span>
            </summary>
            <div className="section-body">
              {sec.id === 'skate' && <SizeCard model={model} session={session} side={side} />}
              {qs.map((q) => {
                const def = resolveQuestion(q, session.skater)
                if (!def) return null
                return (
                  <QuestionControl
                    key={q}
                    q={def}
                    value={getAnswer(session, side, q)}
                    onChange={(v) => setAnswer(dispatch, side, q, v)}
                  />
                )
              })}
              {sec.id === 'foot' && <CopyFromOther session={session} side={side} dispatch={dispatch} />}
            </div>
          </details>
        )
      })}

      <details className="section" open>
        <summary>
          <span className="section-title">Frame position · {sideName(side).toLowerCase()}</span>
        </summary>
        <div className="section-body">
          <FrameControls side={side} frame={session.feet[side].frame} proposed={proposed} model={model} dispatch={dispatch} />
        </div>
      </details>
    </div>
  )
}

function SizeCard({ model, session, side }: { model: SkateModel; session: SessionState; side: Side }) {
  const boot = bootOf(session.skater)
  const a = session.feet[side].answers
  if (boot.sizing === 'eu') return <EuSizeCard model={model} session={session} side={side} />
  if (boot.sizing === 'bont-legacy') {
    return <p className="note">{boot.short}: {boot.widths.toLowerCase()}. It uses Bont’s older size chart, so check your size on Bont’s sizing page.</p>
  }
  const row = sizeRow(session.skater.bootSize)
  if (!row) {
    return (
      <p className="note">
        Bont’s 2026 sizing uses the longest foot length in mm as the size. Pick your size to compare it with your measurements.
      </p>
    )
  }
  const { verdict, notes, suggestedSize } = model.sizing
  return (
    <div className="size-card">
      <dl>
        <div>
          <dt>Size {row.size} fits</dt>
          <dd className="dd-stack">
            <span>{row.footMin}–{row.footMax} mm long</span>
            <span>{row.widthMin}–{row.widthMax} mm wide</span>
          </dd>
        </div>
        <div>
          <dt>Mount</dt>
          <dd>
            {boot.mount.spacing(row.size)} mm · {boot.mount.label.toLowerCase()}
          </dd>
        </div>
        {a.lengthMm !== undefined && (
          <div>
            <dt>{sideName(side)} foot</dt>
            <dd>
              {a.lengthMm}
              {a.widthMm !== undefined ? ` × ${a.widthMm}` : ''} mm
              {verdict.length && <span className={`pill pill-${verdict.length === 'snug' ? 'ok' : 'warn'}`}>{lengthWord(verdict.length)}</span>}
              {verdict.width && <span className={`pill pill-${verdict.width === 'in-range' ? 'ok' : 'warn'}`}>{widthWord(verdict.width)}</span>}
            </dd>
          </div>
        )}
      </dl>
      {notes.map((n) => (
        <p key={n} className="note">
          {n}
        </p>
      ))}
      {suggestedSize !== undefined && suggestedSize !== row.size && (
        <p className="note note-warn">Your measured length falls in size {suggestedSize}.</p>
      )}
    </div>
  )
}

function EuSizeCard({ model, session, side }: { model: SkateModel; session: SessionState; side: Side }) {
  const size = session.skater.bootSize
  const a = session.feet[side].answers
  if (size === undefined) {
    return <p className="note">Urban skates are sold in EU shoe sizes. Pick yours to compare it with your foot length.</p>
  }
  const { verdict, notes } = model.sizing
  return (
    <div className="size-card">
      <dl>
        <div>
          <dt>EU {size} fits</dt>
          <dd>about a {euToFootMm(size)} mm foot</dd>
        </div>
        {a.lengthMm !== undefined && (
          <div>
            <dt>{sideName(side)} foot</dt>
            <dd>
              {a.lengthMm} mm
              {verdict.length && <span className={`pill pill-${verdict.length === 'snug' ? 'ok' : 'warn'}`}>{lengthWord(verdict.length)}</span>}
            </dd>
          </div>
        )}
      </dl>
      {notes.map((n) => (
        <p key={n} className="note">
          {n}
        </p>
      ))}
      <p className="note">Brands size differently, so treat this as a rough check.</p>
    </div>
  )
}

function CopyFromOther({ session, side, dispatch }: { session: SessionState; side: Side; dispatch: Dispatch<Action> }) {
  const other = side === 'R' ? 'L' : 'R'
  const src = session.feet[other].answers
  if (src.lengthMm === undefined && src.arch === undefined && src.instep === undefined) return null
  return (
    <button
      type="button"
      className="btn btn-quiet"
      onClick={() =>
        dispatch({
          type: 'foot',
          side,
          patch: { lengthMm: src.lengthMm, widthMm: src.widthMm, arch: src.arch, instep: src.instep },
        })
      }
    >
      Copy measurements from the {other === 'R' ? 'right' : 'left'} foot
    </button>
  )
}

function lengthWord(v: NonNullable<SkateModel['sizing']['verdict']['length']>) {
  return { short: 'too short', snug: 'length fits', roomy: 'a little long', long: 'too long' }[v]
}
function widthWord(v: NonNullable<SkateModel['sizing']['verdict']['width']>) {
  return { narrow: 'extra width', 'in-range': 'width fits', wide: 'too narrow' }[v]
}
