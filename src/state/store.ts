import { useCallback, useEffect, useReducer } from 'react'
import type {
  FootAnswers,
  FramePosition,
  PainMark,
  SessionState,
  Side,
  SkaterAnswers,
} from '../domain/types'
import type { Action as FixAction } from '../engine/types'
import { normalizeSkater } from '../domain/equipment'
import { EXAMPLE_SESSION, blankSession } from './examples'
import { sanitizeSession } from './sanitize'

const STORAGE_KEY = 'skate-hotspot/session/v1'

export type Action =
  | { type: 'skater'; patch: Partial<SkaterAnswers> }
  | { type: 'foot'; side: Side; patch: Partial<FootAnswers> }
  | { type: 'frame'; side: Side; patch: Partial<FramePosition> }
  | { type: 'mark/upsert'; side: Side; mark: PainMark }
  | { type: 'mark/remove'; side: Side; id: string }
  | { type: 'replace'; session: SessionState }
  | { type: 'apply'; side: Side; step: FixAction; at: string }
  | { type: 'log/clear' }

function reducer(state: SessionState, action: Action): SessionState {
  // Any edit turns the example into the skater's own session.
  const own = { ...state, isExample: false }
  switch (action.type) {
    case 'skater':
      // Switching skates can invalidate the wheel setup or size, so normalise on every change.
      return { ...own, skater: normalizeSkater(switching(state.skater, action.patch)) }
    case 'foot':
      return withFoot(own, action.side, (f) => ({ ...f, answers: { ...f.answers, ...action.patch } }))
    case 'frame':
      return withFoot(own, action.side, (f) => ({ ...f, frame: { ...f.frame, ...action.patch } }))
    case 'mark/upsert':
      return withFoot(own, action.side, (f) => {
        const i = f.marks.findIndex((m) => m.id === action.mark.id)
        const marks = i === -1 ? [...f.marks, action.mark] : f.marks.map((m, j) => (j === i ? action.mark : m))
        return { ...f, marks }
      })
    case 'mark/remove':
      return withFoot(own, action.side, (f) => ({ ...f, marks: f.marks.filter((m) => m.id !== action.id) }))
    case 'replace':
      return action.session
    case 'apply':
      return applyFix(own, action.side, action.step, action.at)
    case 'log/clear':
      return { ...own, log: [] }
  }
}

/** Changing between speed and urban skates clears the size (the sizing systems differ). */
function switching(prev: SkaterAnswers, patch: Partial<SkaterAnswers>): SkaterAnswers {
  const next = { ...prev, ...patch }
  if (patch.kind && patch.kind !== (prev.kind ?? 'speed')) {
    next.bootSize = undefined
    next.wheels = undefined
    next.boot = patch.kind === 'urban' ? 'urban' : undefined
  }
  return next
}

/** Records a change the skater made: updates their answers and frame, and logs it. */
export function applyFix(s: SessionState, side: Side, step: FixAction, at: string): SessionState {
  const eff = step.effect ?? {}
  let next: SessionState = { ...s, skater: { ...s.skater, ...eff.skater } }
  if (eff.heatMold) {
    next.skater.heatMolded = s.skater.heatMolded === undefined || s.skater.heatMolded === 'never' ? 'once' : 'multiple'
  }
  if (eff.stretched) {
    const z = eff.stretched
    next = withFoot(next, side, (f) => ({
      ...f,
      answers: { ...f.answers, stretched: [...new Set([...(f.answers.stretched ?? []), z])] },
    }))
  }
  if (eff.resetFrame) {
    next = withFoot(next, side, (f) => ({ ...f, frame: { ...f.frame, frontMm: 0, rearMm: 0 } }))
  }
  const d = step.frameDelta
  if (d) {
    const r = (n: number) => Math.round(n * 10) / 10
    const lateral = !!(d.frontMm || d.rearMm)
    next = withFoot(next, side, (f) => ({
      ...f,
      // The stand and glide tests describe the old position, so they need redoing.
      answers: lateral ? { ...f.answers, balanceTip: undefined, ankleRoll: undefined } : f.answers,
      frame: {
        frontMm: r(f.frame.frontMm + (d.frontMm ?? 0)),
        rearMm: r(f.frame.rearMm + (d.rearMm ?? 0)),
        foreAftMm: r(f.frame.foreAftMm + (d.foreAftMm ?? 0)),
      },
    }))
  }
  return { ...next, log: [...(s.log ?? []), { at, side, actionId: step.id, title: step.title }] }
}

function withFoot(s: SessionState, side: Side, fn: (f: SessionState['feet'][Side]) => SessionState['feet'][Side]) {
  return { ...s, feet: { ...s.feet, [side]: fn(s.feet[side]) } }
}

/** Saved data is untrusted: it is rebuilt field by field, and anything unusable falls back to the example. */
export function loadSession(raw: string | null): SessionState {
  if (!raw || raw.length > 500_000) return EXAMPLE_SESSION
  try {
    return sanitizeSession(JSON.parse(raw)) ?? EXAMPLE_SESSION
  } catch {
    return EXAMPLE_SESSION
  }
}

function load(): SessionState {
  try {
    return loadSession(localStorage.getItem(STORAGE_KEY))
  } catch {
    // Storage blocked (private mode, site data off): start from the example.
    return EXAMPLE_SESSION
  }
}

export function useSession() {
  const [session, dispatch] = useReducer(reducer, undefined, load)

  useEffect(() => {
    try {
      if (session.isExample) localStorage.removeItem(STORAGE_KEY)
      else localStorage.setItem(STORAGE_KEY, JSON.stringify(session))
    } catch {
      // Storage can be unavailable (private mode, blocked site data); the app works without it.
    }
  }, [session])

  const startFresh = useCallback(() => dispatch({ type: 'replace', session: blankSession() }), [])

  const loadExample = useCallback(() => dispatch({ type: 'replace', session: EXAMPLE_SESSION }), [])

  return { session, dispatch, startFresh, loadExample }
}

export function newMarkId() {
  return Math.random().toString(36).slice(2, 9)
}
