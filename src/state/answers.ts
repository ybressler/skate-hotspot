import type { Dispatch } from 'react'
import type { FootAnswers, SessionState, Side, SkaterAnswers } from '../domain/types'
import type { QuestionId } from '../engine/types'
import type { Action } from './store'

export function getAnswer(session: SessionState, side: Side, q: QuestionId): unknown {
  if (q === 'frame') return session.feet[side].frame
  const [scope, key] = q.split('.') as ['foot' | 'skater', string]
  return scope === 'foot'
    ? (session.feet[side].answers as Record<string, unknown>)[key]
    : (session.skater as Record<string, unknown>)[key]
}

export function setAnswer(dispatch: Dispatch<Action>, side: Side, q: QuestionId, value: unknown) {
  if (q === 'frame') return
  const [scope, key] = q.split('.') as ['foot' | 'skater', string]
  if (scope === 'foot') dispatch({ type: 'foot', side, patch: { [key]: value } as Partial<FootAnswers> })
  else dispatch({ type: 'skater', patch: { [key]: value } as Partial<SkaterAnswers> })
}
