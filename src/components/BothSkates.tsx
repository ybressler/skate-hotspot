import type { Side } from '../domain/types'
import type { Confidence, Diagnosis } from '../engine/types'

const CONF: Record<Confidence, string> = { strong: 'Very likely', likely: 'Likely', possible: 'Possible', weak: 'Unlikely' }

/** One line per skate: its most likely cause and the next change. */
export function BothSkates({
  side,
  dxs,
  counts,
  onOpen,
}: {
  side: Side
  dxs: Record<Side, Diagnosis>
  counts: Record<Side, number>
  onOpen: (s: Side) => void
}) {
  return (
    <section className="both" aria-label="Both skates at a glance">
      {(['L', 'R'] as Side[]).map((s) => {
        const top = dxs[s].reported[0]
        return (
          <button key={s} type="button" className={`both-row${s === side ? ' is-current' : ''}`} onClick={() => onOpen(s)}>
            <span className="both-side">
              {s === 'L' ? 'Left' : 'Right'}
              <span className="both-count">
                {counts[s]} mark{counts[s] === 1 ? '' : 's'}
              </span>
            </span>
            {top ? (
              <span className="both-main">
                <span className="both-title">
                  {top.hyp.title} <span className={`conf conf-${top.confidence}`}>{CONF[top.confidence]}</span>
                </span>
                {dxs[s].next && <span className="both-next">Next: {dxs[s].next!.action.title}</span>}
              </span>
            ) : (
              <span className="both-main both-empty">{counts[s] ? 'Nothing stands out yet' : 'No pain marked'}</span>
            )}
            <span className="both-go" aria-hidden="true">
              →
            </span>
          </button>
        )
      })}
    </section>
  )
}
