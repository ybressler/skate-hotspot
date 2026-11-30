import { RESULTS, RESULT_LABEL, type OutcomeResult } from '../../data/schema'

/** One row of result chips for a change the skater made. Tapping the chosen result again clears it. */
export function OutcomeChips({
  label,
  detail,
  value,
  onChange,
}: {
  label: string
  detail?: string
  value: OutcomeResult | undefined
  onChange: (v: OutcomeResult | undefined) => void
}) {
  return (
    <div className="q contrib-outcome">
      <div className="q-head">
        <span className="q-label">{label}</span>
        {detail && <span className="q-context"> · {detail}</span>}
      </div>
      <div className="chips" role="radiogroup" aria-label={`Did “${label}” help?`}>
        {RESULTS.map((r) => (
          <button
            key={r}
            type="button"
            role="radio"
            aria-checked={value === r}
            className={`chip${value === r ? ' is-on' : ''}`}
            onClick={() => onChange(value === r ? undefined : r)}
          >
            {RESULT_LABEL[r]}
          </button>
        ))}
      </div>
    </div>
  )
}
