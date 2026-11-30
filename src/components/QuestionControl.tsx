import { useId, useState } from 'react'
import type { Question } from '../domain/questions'
import { onRadioGroupKeyDown, radioTabIndex } from './roving'

interface Props {
  q: Question
  value: unknown
  onChange: (v: unknown) => void
  /** Label prefix, e.g. "Right foot". */
  context?: string
  compact?: boolean
}

export function QuestionControl({ q, value, onChange, context, compact }: Props) {
  // The same question can appear twice (Details and the fix plan), so ids must be unique per instance.
  const id = `q${useId().replace(/:/g, '')}`
  const label = (
    <span className="q-label" id={`${id}-label`}>
      {q.label}
      {context && <span className="q-context"> · {context}</span>}
    </span>
  )

  return (
    <div className={`q${compact ? ' is-compact' : ''}`} data-kind={q.kind}>
      {q.kind === 'number' || q.kind === 'select' ? (
        <label htmlFor={id} className="q-head">
          {label}
        </label>
      ) : (
        <div className="q-head">{label}</div>
      )}
      {q.help && !compact && <p className="q-help">{q.help}</p>}

      {q.kind === 'choice' && (
        <div className="chips" role="radiogroup" aria-labelledby={`${id}-label`} onKeyDown={onRadioGroupKeyDown}>
          {q.options.map((o, i) => {
            const on = value === o.value
            return (
              <button
                key={String(o.value)}
                type="button"
                role="radio"
                aria-checked={on}
                tabIndex={radioTabIndex(on, i, q.options.some((x) => x.value === value))}
                className={`chip${on ? ' is-on' : ''}`}
                onClick={() => onChange(on ? undefined : o.value)}
              >
                {o.label}
              </button>
            )
          })}
        </div>
      )}

      {q.kind === 'multi' && (
        <div className="chips" role="group" aria-labelledby={`${id}-label`}>
          {q.options.map((o) => {
            const list = (value as string[] | undefined) ?? []
            const on = list.includes(o.value)
            return (
              <button
                key={o.value}
                type="button"
                aria-pressed={on}
                className={`chip${on ? ' is-on' : ''}`}
                onClick={() => onChange(on ? list.filter((x) => x !== o.value) : [...list, o.value])}
              >
                {o.label}
              </button>
            )
          })}
          <button
            type="button"
            aria-pressed={Array.isArray(value) && value.length === 0}
            className={`chip chip-none${Array.isArray(value) && value.length === 0 ? ' is-on' : ''}`}
            onClick={() => onChange(Array.isArray(value) && value.length === 0 ? undefined : [])}
          >
            None
          </button>
        </div>
      )}

      {q.kind === 'select' && (
        <select
          id={id}
          className="input"
          value={value === undefined ? '' : String(value)}
          onChange={(e) => onChange(e.target.value === '' ? undefined : Number(e.target.value))}
        >
          <option value="">Choose…</option>
          {q.options.map((o) => (
            <option key={o.value} value={o.value}>
              {o.label}
            </option>
          ))}
        </select>
      )}

      {q.kind === 'number' && <NumberInput id={id} q={q} value={value as number | undefined} onChange={onChange} />}
    </div>
  )
}

function NumberInput({
  id,
  q,
  value,
  onChange,
}: {
  id: string
  q: Extract<Question, { kind: 'number' }>
  value: number | undefined
  onChange: (v: unknown) => void
}) {
  // Keep the raw text so typing "26" on the way to "265" isn't rejected mid-entry,
  // and resync when the value changes from outside (example loaded, copied from other foot).
  const [text, setText] = useState(value === undefined ? '' : String(value))
  const [seen, setSeen] = useState(value)
  if (value !== seen) {
    setSeen(value)
    setText(value === undefined ? '' : String(value))
  }

  const commit = (raw: string) => {
    if (raw.trim() === '') return onChange(undefined)
    const n = Number(raw)
    if (Number.isFinite(n) && n >= q.min && n <= q.max) onChange(n)
  }
  const n = Number(text)
  const invalid = text !== '' && (!Number.isFinite(n) || n < q.min || n > q.max)

  return (
    <div className="input-unit">
      <input
        id={id}
        className="input"
        type="number"
        inputMode="decimal"
        min={q.min}
        max={q.max}
        step={q.step}
        placeholder={q.placeholder}
        value={text}
        aria-invalid={invalid || undefined}
        aria-describedby={invalid ? `${id}-err` : undefined}
        onChange={(e) => {
          setText(e.target.value)
          commit(e.target.value)
        }}
      />
      {q.unit && <span className="unit">{q.unit}</span>}
      {invalid && (
        <span className="input-err" id={`${id}-err`}>
          Enter {q.min}–{q.max} {q.unit}
        </span>
      )}
    </div>
  )
}
