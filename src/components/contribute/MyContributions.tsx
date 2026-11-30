import { useState } from 'react'
import { monthOf, type Outcome, type OutcomeResult, type StoredSubmission } from '../../data/schema'
import type { ContributionStore } from '../../data/store'
import { StoreError } from '../../data/storeUtil'
import type { SessionState } from '../../domain/types'
import { findingTitle, monthLabel, sideName } from './labels'
import { OutcomeChips } from './OutcomeChips'

interface Props {
  store: ContributionStore
  session: SessionState
  entries: StoredSubmission[] | null
  error?: string
  onChanged: () => void
}

/** The viewer's own contributions: review, add outcomes later, or delete. */
export function MyContributions({ store, session, entries, error, onChanged }: Props) {
  if (error) return <p className="note note-warn">{error}</p>
  if (!entries) return <p className="note">Loading your contributions…</p>
  if (!entries.length) return <p className="note">Nothing shared yet. Your contributions will appear here so you can update or delete them.</p>
  return (
    <ul className="contrib-list">
      {[...entries].reverse().map((e) => (
        <Entry key={e.id} entry={e} store={store} session={session} onChanged={onChanged} />
      ))}
    </ul>
  )
}

function Entry({ entry, store, session, onChanged }: { entry: StoredSubmission; store: ContributionStore; session: SessionState; onChanged: () => void }) {
  const s = entry.submission
  const [mode, setMode] = useState<'view' | 'outcomes' | 'confirm-delete'>('view')
  const [busy, setBusy] = useState(false)
  const [err, setErr] = useState<string>()
  const [draft, setDraft] = useState<Record<string, OutcomeResult | undefined>>({})

  const marks = s.feet.L.marks.length + s.feet.R.marks.length
  const pins = [...s.feet.L.marks, ...s.feet.R.marks].filter((m) => m.pin).length
  const rows = outcomeRows(s.outcomes, session)

  const run = async (fn: () => Promise<void>) => {
    setBusy(true)
    setErr(undefined)
    try {
      await fn()
      setMode('view')
      onChanged()
    } catch (e) {
      setErr(e instanceof StoreError ? e.message : 'That didn’t work. Try again in a moment.')
    } finally {
      setBusy(false)
    }
  }

  return (
    <li className="contrib-entry">
      <div className="contrib-entry-head">
        <span className="contrib-entry-month">{monthLabel(s.createdMonth)}</span>
        <span className="contrib-entry-count">
          {marks} mark{marks === 1 ? '' : 's'}
          {pins > 0 && ` · ${pins} pin${pins === 1 ? '' : 's'}`}
        </span>
      </div>
      <ul className="contrib-entry-findings">
        {(['L', 'R'] as const).map((side) => {
          const top = s.feet[side].diagnosis.topFindings[0]
          if (!s.feet[side].marks.length) return null
          return (
            <li key={side}>
              <b>{sideName(side)}:</b> {top ? findingTitle(top.id) : 'nothing stood out'}
            </li>
          )
        })}
      </ul>
      {s.outcomes.length > 0 && mode !== 'outcomes' && (
        <p className="contrib-quiet">
          {s.outcomes.length} outcome{s.outcomes.length === 1 ? '' : 's'} recorded
        </p>
      )}

      {mode === 'outcomes' && (
        <div className="contrib-entry-edit">
          {rows.length === 0 ? (
            <p className="contrib-quiet">No changes logged yet. Use “I’ve made this change” on the Fit bench, then come back.</p>
          ) : (
            rows.map((r) => (
              <OutcomeChips
                key={r.key}
                label={r.title}
                detail={`${sideName(r.side)} · ${monthLabel(r.month)}`}
                value={r.key in draft ? draft[r.key] : r.result}
                onChange={(v) => setDraft((d) => ({ ...d, [r.key]: v }))}
              />
            ))
          )}
          <div className="contrib-actions">
            <button type="button" className="btn btn-quiet" onClick={() => setMode('view')} disabled={busy}>
              Cancel
            </button>
            <button
              type="button"
              className="btn btn-primary"
              disabled={busy || rows.length === 0}
              onClick={() =>
                run(() =>
                  store.setOutcomes(
                    entry.id,
                    rows.flatMap((r) => {
                      const result = r.key in draft ? draft[r.key] : r.result
                      return result ? [{ actionId: r.actionId, title: r.title, side: r.side, month: r.month, result }] : []
                    }),
                  ),
                )
              }
            >
              {busy ? 'Saving…' : 'Save outcomes'}
            </button>
          </div>
        </div>
      )}

      {mode === 'view' && (
        <div className="contrib-actions">
          <button
            type="button"
            className="btn btn-quiet"
            onClick={() => {
              setDraft({})
              setMode('outcomes')
            }}
          >
            Update outcomes
          </button>
          <button type="button" className="btn btn-danger-quiet" onClick={() => setMode('confirm-delete')}>
            Delete
          </button>
        </div>
      )}

      {mode === 'confirm-delete' && (
        <div className="contrib-confirm" role="group" aria-label="Confirm delete">
          <p className="contrib-quiet">Delete this contribution for good?</p>
          <div className="contrib-actions">
            <button type="button" className="btn btn-quiet" onClick={() => setMode('view')} disabled={busy}>
              Keep it
            </button>
            <button type="button" className="btn btn-danger-quiet" disabled={busy} onClick={() => run(() => store.remove(entry.id))}>
              {busy ? 'Deleting…' : 'Yes, delete'}
            </button>
          </div>
        </div>
      )}

      {err && (
        <p className="note note-warn" role="alert">
          {err}
        </p>
      )}
    </li>
  )
}

interface Row {
  key: string
  actionId: string
  title: string
  side: 'L' | 'R'
  month: string
  result?: OutcomeResult
}

/** Outcomes already stored, plus changes logged since that this entry doesn't cover yet. */
function outcomeRows(stored: Outcome[], session: SessionState): Row[] {
  const rows: Row[] = stored.map((o) => ({ key: `${o.side}|${o.actionId}|${o.month}`, ...o }))
  const seen = new Set(rows.map((r) => r.key))
  for (const e of session.log ?? []) {
    const d = new Date(e.at)
    const month = Number.isNaN(d.getTime()) ? '' : monthOf(d)
    const key = `${e.side}|${e.actionId}|${month}`
    if (!month || seen.has(key)) continue
    seen.add(key)
    rows.push({ key, actionId: e.actionId, title: e.title, side: e.side, month })
  }
  return rows
}
