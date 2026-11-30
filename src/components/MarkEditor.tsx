import { useEffect, useRef } from 'react'
import { markName } from '../domain/pins'
import type { Moment, Onset, PainMark, Sensation, Severity } from '../domain/types'
import { ZONE_BY_ID } from '../domain/zones'
import { onRadioGroupKeyDown, radioTabIndex } from './roving'

const SENSATIONS: { value: Sensation; label: string }[] = [
  { value: 'pressure', label: 'Pressure' },
  { value: 'sharp', label: 'Sharp' },
  { value: 'numb', label: 'Numb / tingling' },
  { value: 'burning', label: 'Burning' },
  { value: 'rubbing', label: 'Rubbing / blister' },
  { value: 'cramp', label: 'Cramp' },
]
const SEVERITY: { value: Severity; label: string }[] = [
  { value: 1, label: 'Noticeable' },
  { value: 2, label: 'Distracting' },
  { value: 3, label: 'Have to stop' },
]
const MOMENTS: { value: Moment; label: string }[] = [
  { value: 'standing', label: 'Standing still' },
  { value: 'straights', label: 'Straights' },
  { value: 'corners', label: 'Corners' },
  { value: 'pushoff', label: 'Push-off' },
]
const ONSET: { value: Onset; label: string }[] = [
  { value: 'immediate', label: 'Right away' },
  { value: 'minutes', label: 'After a few minutes' },
  { value: 'late', label: 'After 20+ minutes' },
]

interface Props {
  mark: PainMark
  sideLabel: string
  onChange: (m: PainMark) => void
  onRemove: () => void
  onClose: () => void
}

export function MarkEditor({ mark, sideLabel, onChange, onRemove, onClose }: Props) {
  const zone = ZONE_BY_ID[mark.zone]
  const name = markName(mark)
  const ref = useRef<HTMLElement>(null)
  // The spot (or list button) that opened these details, so focus can go back to it on close.
  const opener = useRef<HTMLElement | null>(null)
  const set = (patch: Partial<PainMark>) => onChange({ ...mark, ...patch })
  const id = mark.id

  useEffect(() => {
    const active = document.activeElement as HTMLElement | null
    if (active && active !== document.body && !ref.current?.contains(active)) opener.current = active
    ref.current?.querySelector<HTMLElement>('[aria-checked="true"]')?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && onClose()
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [id, onClose])

  useEffect(
    () => () => {
      // Closing removes the focused control; send focus back to the spot rather than the page top.
      // A pin's details open from the pin aim, which is gone by then: go to the new pin instead.
      const el = opener.current?.isConnected
        ? opener.current
        : Array.from(document.querySelectorAll<HTMLElement>(`[data-mark-id="${CSS.escape(id)}"]`)).find((e) => e.getClientRects().length > 0)
      if (el && document.activeElement === document.body) el.focus({ preventScroll: true })
    },
    [id],
  )

  const isAnkle = mark.zone === 'med-malleolus' || mark.zone === 'lat-malleolus'

  return (
    <section className="editor" id="mark-editor" aria-label={`${name} details`} ref={ref}>
      <header className="editor-head">
        <div>
          <p className="eyebrow">
            {sideLabel} skate · tap the {mark.pin ? 'pin' : 'spot'} again to remove it
          </p>
          <h3 className="editor-title">{name}</h3>
          <p className="editor-anatomy">
            {mark.pin ? `Counts as the ${zone.name.toLowerCase()} spot in the fix plan · ${zone.anatomy}` : zone.anatomy}
          </p>
        </div>
        <button type="button" className="icon-btn" aria-label="Close details" onClick={onClose}>
          <svg viewBox="0 0 20 20" width="18" height="18" aria-hidden="true">
            <path d="M5 5l10 10M15 5L5 15" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" />
          </svg>
        </button>
      </header>

      <Field label="Feels like">
        <Radio label="Feels like" options={SENSATIONS} value={mark.sensation} onChange={(v) => set({ sensation: v })} />
      </Field>
      <Field label="How bad">
        <Radio label="How bad" options={SEVERITY} value={mark.severity} onChange={(v) => set({ severity: v })} segmented />
      </Field>
      <Field label="When" hint="Pick all that apply">
        <div className="chips" role="group" aria-label="When">
          {MOMENTS.map((o) => {
            const on = mark.moments.includes(o.value)
            return (
              <button
                key={o.value}
                type="button"
                aria-pressed={on}
                className={`chip${on ? ' is-on' : ''}`}
                onClick={() => set({ moments: on ? mark.moments.filter((x) => x !== o.value) : [...mark.moments, o.value] })}
              >
                {o.label}
              </button>
            )
          })}
        </div>
      </Field>
      <Field label="Starts">
        <Radio label="Starts" options={ONSET} value={mark.onset} onChange={(v) => set({ onset: v })} />
      </Field>
      {isAnkle && (
        <Field label="Where on the bone" hint="Tap again to clear">
          <Radio
            label="Where on the bone"
            options={[
              { value: 'below' as const, label: 'Below it' },
              { value: 'on' as const, label: 'On it' },
              { value: 'above' as const, label: 'Above it' },
            ]}
            value={mark.where}
            onChange={(v) => set({ where: mark.where === v ? undefined : v })}
          />
        </Field>
      )}

      <footer className="editor-foot">
        <button type="button" className="btn btn-danger-quiet" onClick={onRemove}>
          Remove mark
        </button>
        <button type="button" className="btn btn-primary" onClick={onClose}>
          Done
        </button>
      </footer>
    </section>
  )
}

function Field({ label, hint, children }: { label: string; hint?: string; children: React.ReactNode }) {
  return (
    <div className="field">
      <div className="field-label">
        {label}
        {hint && <span className="field-hint"> · {hint}</span>}
      </div>
      {children}
    </div>
  )
}

function Radio<V extends string | number>({
  label,
  options,
  value,
  onChange,
  segmented,
}: {
  label: string
  options: { value: V; label: string }[]
  value: V | undefined
  onChange: (v: V) => void
  segmented?: boolean
}) {
  return (
    <div className={segmented ? 'segmented' : 'chips'} role="radiogroup" aria-label={label} onKeyDown={onRadioGroupKeyDown}>
      {options.map((o, i) => (
        <button
          key={String(o.value)}
          type="button"
          role="radio"
          aria-checked={value === o.value}
          tabIndex={radioTabIndex(value === o.value, i, options.some((x) => x.value === value))}
          className={`${segmented ? 'seg' : 'chip'}${value === o.value ? ' is-on' : ''}`}
          data-sev={segmented ? o.value : undefined}
          onClick={() => onChange(o.value)}
        >
          {o.label}
        </button>
      ))}
    </div>
  )
}
