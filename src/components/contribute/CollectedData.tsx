import { useMemo, useState } from 'react'
import { aggregate } from '../../data/aggregate'
import { exportJson, saveFile } from '../../data/export'
import { CAUSES, CAUSE_LABEL, monthOf, type StoredSubmission } from '../../data/schema'
import type { ContributionStore } from '../../data/store'
import { ZONE_BY_ID } from '../../domain/zones'
import { findingTitle } from './labels'

/** The owner's and editors' view of everything collected. */
export function CollectedData({ store, entries, error, onReload }: { store: ContributionStore; entries: StoredSubmission[] | null; error?: string; onReload: () => void }) {
  const agg = useMemo(() => (entries ? aggregate(entries) : null), [entries])
  const [saveMsg, setSaveMsg] = useState<string>()

  const onExport = async () => {
    if (!entries) return
    const result = await saveFile(`skate-hotspot-contributions-${monthOf(new Date())}.json`, exportJson(entries))
    setSaveMsg(
      result === 'saved'
        ? 'Export ready.'
        : result === 'declined'
          ? 'Export cancelled.'
          : result === 'busy'
            ? 'Another download is waiting for your answer. Try again after it.'
            : 'Downloads aren’t available in this view. Ask Claude to read the data back instead.',
    )
  }

  return (
    <section className="contrib-step contrib-collected" aria-labelledby="collected-h">
      <div className="contrib-collected-head">
        <div className="contrib-collected-title">
          <h2 className="contrib-h" id="collected-h">
            Collected data
          </h2>
          <p className="contrib-quiet">
            {store.kind === 'local'
              ? 'Everything saved in this browser.'
              : 'Only the page owner and editors see this. Claude can also read it back and analyse it on request.'}
          </p>
        </div>
        <div className="contrib-actions">
          <button type="button" className="btn btn-quiet" onClick={onReload}>
            Refresh
          </button>
          <button type="button" className="btn btn-primary" onClick={onExport} disabled={!entries?.length}>
            Export JSON
          </button>
        </div>
      </div>
      {saveMsg && (
        <p className="note" role="status">
          {saveMsg}
        </p>
      )}
      {error && <p className="note note-warn">{error}</p>}
      {!error && !agg && <p className="note">Loading collected data…</p>}
      {agg && agg.count === 0 && <p className="note">No contributions yet. Share this page with Contributor access so skaters can add theirs.</p>}
      {agg && agg.count > 0 && (
        <>
          <dl className="contrib-stats">
            <div>
              <dt>Contributions</dt>
              <dd>{agg.count}</dd>
            </div>
            <div>
              <dt>Pain marks</dt>
              <dd>{agg.marks.total}</dd>
            </div>
            <div>
              <dt>Left / right</dt>
              <dd>
                {agg.marks.L} / {agg.marks.R}
              </dd>
            </div>
            <div>
              <dt>Of them pins</dt>
              <dd>{agg.marks.pins}</dd>
            </div>
          </dl>

          <div className="contrib-collected-grid">
            <div>
              <h3 className="contrib-sub">Where skaters hurt</h3>
              {agg.marks.pins > 0 && <p className="contrib-quiet">Pins count under the spot nearest to them.</p>}
              <Bars rows={agg.zoneRanking.map((r) => ({ key: r.zone, label: ZONE_BY_ID[r.zone].name, count: r.count }))} />
            </div>
            <div>
              <h3 className="contrib-sub">Leading finding per skate</h3>
              <Bars rows={agg.leadingFindings.slice(0, 8).map((r) => ({ key: r.id, label: findingTitle(r.id), count: r.count }))} />
              <h3 className="contrib-sub">What skaters think the cause is</h3>
              <Bars
                rows={CAUSES.filter((c) => agg.causes[c] > 0)
                  .map((c) => ({ key: c, label: CAUSE_LABEL[c], count: agg.causes[c] }))
                  .sort((a, b) => b.count - a.count)}
              />
            </div>
          </div>

          {Object.keys(agg.outcomes).length > 0 && (
            <>
              <h3 className="contrib-sub">Did the changes help?</h3>
              <div className="contrib-table-wrap">
                <table className="contrib-table">
                  <thead>
                    <tr>
                      <th scope="col">Change</th>
                      <th scope="col">Helped</th>
                      <th scope="col">Partly</th>
                      <th scope="col">No change</th>
                      <th scope="col">Worse</th>
                      <th scope="col">Too early</th>
                    </tr>
                  </thead>
                  <tbody>
                    {Object.entries(agg.outcomes)
                      .sort((a, b) => total(b[1]) - total(a[1]))
                      .map(([id, o]) => (
                        <tr key={id}>
                          <th scope="row">{o.title}</th>
                          <td>{o.helped}</td>
                          <td>{o.partly}</td>
                          <td>{o.noChange}</td>
                          <td>{o.worse}</td>
                          <td>{o.tooEarly}</td>
                        </tr>
                      ))}
                  </tbody>
                </table>
              </div>
            </>
          )}
        </>
      )}
    </section>
  )
}

function Bars({ rows }: { rows: { key: string; label: string; count: number }[] }) {
  if (!rows.length) return <p className="note">None yet.</p>
  const max = Math.max(...rows.map((r) => r.count))
  return (
    <ul className="contrib-bars">
      {rows.map((r) => (
        <li key={r.key}>
          <span className="contrib-bar-label" title={r.label}>
            {r.label}
          </span>
          <span className="contrib-bar-track" aria-hidden="true">
            <span style={{ width: `${(r.count / max) * 100}%` }} />
          </span>
          <span className="contrib-bar-n">{r.count}</span>
        </li>
      ))}
    </ul>
  )
}

function total(o: { helped: number; partly: number; noChange: number; worse: number; tooEarly: number }) {
  return o.helped + o.partly + o.noChange + o.worse + o.tooEarly
}
