import type { Dispatch } from 'react'
import { RAYS } from '../domain/geometry'
import { lineVAt, toeReadout, type SkateModel } from '../domain/model'
import type { FramePosition, Side } from '../domain/types'
import type { Action } from '../state/store'
import { MountGauge } from './MountGauge'

interface Props {
  side: Side
  frame: FramePosition
  proposed?: FramePosition
  model: SkateModel
  dispatch: Dispatch<Action>
}

export function FrameControls({ side, frame, proposed, model, dispatch }: Props) {
  const set = (patch: Partial<FramePosition>) => dispatch({ type: 'frame', side, patch })
  const begg = beggLine(model)

  return (
    <div className="frame-controls">
      <p className="q-help">
        Where the frame’s centreline sits at each mount, measured from Bont’s baseline (heel centre → 2nd-toe centre).
        Set it to match your skate; the drawing updates as you go.
      </p>
      <p className="readout">
        Frame line points <b>{toeReadout(model)}</b>
      </p>

      <Slider id={`front-${side}`} label="Front mount" value={frame.frontMm} min={-12} max={6} onChange={(v) => set({ frontMm: v })} />
      <Slider id={`rear-${side}`} label="Rear mount" value={frame.rearMm} min={-6} max={6} onChange={(v) => set({ rearMm: v })} />
      <Slider
        id={`fa-${side}`}
        label="Fore / aft"
        value={frame.foreAftMm}
        min={-8}
        max={8}
        onChange={(v) => set({ foreAftMm: v })}
        format={(v) => (Math.abs(v) < 0.05 ? 'centred' : `${Math.abs(v).toFixed(1)} mm ${v > 0 ? 'forward' : 'back'}`)}
      />

      <div className="presets" role="group" aria-label="Starting positions">
        <button type="button" className="btn btn-quiet" onClick={() => set({ frontMm: 0, rearMm: 0 })}>
          Bont baseline
        </button>
        <button type="button" className="btn btn-quiet" onClick={() => set({ frontMm: begg.front, rearMm: begg.rear })}>
          Begg line (big/2nd toe gap)
        </button>
      </div>

      <div className="gauges">
        <MountGauge label="Front mount" value={frame.frontMm} proposed={proposed?.frontMm} min={-12} max={6} />
        <MountGauge label="Rear mount" value={frame.rearMm} proposed={proposed?.rearMm} min={-6} max={6} />
      </div>
    </div>
  )
}

function Slider({
  id,
  label,
  value,
  min,
  max,
  onChange,
  format = (v) => (Math.abs(v) < 0.05 ? 'on baseline' : `${Math.abs(v).toFixed(1)} mm ${v < 0 ? 'toward big toe' : 'toward little toe'}`),
}: {
  id: string
  label: string
  value: number
  min: number
  max: number
  onChange: (v: number) => void
  format?: (v: number) => string
}) {
  return (
    <div className="slider">
      <label htmlFor={id} className="slider-head">
        <span className="q-label">{label}</span>
        <span className="slider-value">{format(value)}</span>
      </label>
      <div className="slider-row">
        <button type="button" className="step" aria-label={`${label}: 0.5 mm less`} onClick={() => onChange(round(Math.max(min, value - 0.5)))}>
          −
        </button>
        <input
          id={id}
          type="range"
          min={min}
          max={max}
          step={0.5}
          value={value}
          onChange={(e) => onChange(Number(e.target.value))}
          aria-valuetext={format(value)}
        />
        <button type="button" className="step" aria-label={`${label}: 0.5 mm more`} onClick={() => onChange(round(Math.min(max, value + 0.5)))}>
          +
        </button>
      </div>
    </div>
  )
}

/** Begg's reference line: heel centre to the gap between the big and 2nd toe, evaluated at each mount. */
function beggLine(model: SkateModel): { front: number; rear: number } {
  const gap = ((RAYS[0].tip[1] + RAYS[1].tip[1]) / 2) * model.footW
  const line = {
    rear: [model.footL * 0.13, 0] as const,
    front: [model.footL * 0.97, gap - RAYS[1].tip[1] * model.footW] as const,
  }
  return {
    front: round(lineVAt(line, model.layout.frontMountU)),
    rear: round(lineVAt(line, model.layout.rearMountU)),
  }
}

function round(n: number) {
  return Math.round(n * 2) / 2
}
