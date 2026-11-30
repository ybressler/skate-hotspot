import type {
  FootAnswers,
  FootState,
  FramePosition,
  PainMark,
  SessionState,
  Side,
  SkaterAnswers,
  ZoneId,
} from '../domain/types'
import type { SizingResult } from '../domain/sizing'
import type { BootProfile } from '../domain/equipment'

export type HypId = string
export type QuestionId =
  | `foot.${Exclude<keyof FootAnswers, 'bumps' | 'stretched'>}`
  | 'foot.bumps'
  | 'foot.stretched'
  | `skater.${keyof SkaterAnswers}`
  | 'frame'

export type Category = 'sizing' | 'shell' | 'lacing' | 'footbed' | 'alignment' | 'technique' | 'medical'

/**
 * Order of operations fitters follow (Bont, Powerslide, Begg): rule out the wrong
 * size, fix the foot inside the boot (lacing, footbed, volume), mold the whole shell,
 * then set frame alignment, and only then stretch single spots (the least reversible
 * step). Technique runs in parallel.
 */
export type Stage = 0 | 1 | 2 | 3 | 4 | 5

export const STAGE_LABEL: Record<Stage, string> = {
  0: 'Check first',
  1: 'Free and reversible',
  2: 'Heat-mold the shell',
  3: 'Frame position',
  4: 'Stretch or pad one spot',
  5: 'Technique',
}

export interface Ctx {
  side: Side
  skater: SkaterAnswers
  /** The skates being fitted. */
  boot: BootProfile
  foot: FootState
  answers: FootAnswers
  other: FootState
  sizing: SizingResult
  session: SessionState
  marks: PainMark[]
  /** Marks at any of the given zones. */
  at: (...zones: ZoneId[]) => PainMark[]
  has: (...zones: ZoneId[]) => boolean
  /** Highest severity at the given zones, 0 if none. */
  sev: (...zones: ZoneId[]) => number
  answered: (q: QuestionId) => boolean
}

export interface Rule {
  /** Inputs this rule reads. While any is unanswered the rule is skipped and becomes a candidate question. */
  ask?: QuestionId | QuestionId[]
  weight: number
  test: (c: Ctx) => boolean
  because: string | ((c: Ctx) => string)
}

export interface Action {
  id: string
  stage: Stage
  title: string
  steps: string[]
  reversible: 'yes' | 'mostly' | 'no'
  effort: 'minutes' | 'an hour' | 'shop visit'
  /** Change to the frame position this action makes (drawn as a ghost on the skate). */
  frameDelta?: Partial<FramePosition>
  /** What making this change records in the skater's answers, so the next diagnosis builds on it. */
  effect?: {
    skater?: Partial<SkaterAnswers>
    stretched?: ZoneId
    heatMold?: true
    resetFrame?: true
  }
  caution?: string
}

export interface Hypothesis {
  id: HypId
  category: Category
  title: string
  /** Plain-language mechanism: why this produces the symptom. */
  why: string
  /** Hypothesis is only considered when this holds (usually: a relevant mark exists). */
  gate: (c: Ctx) => boolean
  rules: Rule[]
  actions: (c: Ctx, score: number) => Action[]
  /** Hypothesis it directly contradicts (e.g. frame too medial vs too lateral). */
  opposes?: HypId
  /** Lower = earlier when scores tie. */
  priority: number
  /** Citation keys, see sources.ts */
  sources: string[]
}

export type Confidence = 'strong' | 'likely' | 'possible' | 'weak'

export interface EvidenceLine {
  weight: number
  text: string
}

export interface Finding {
  hyp: Hypothesis
  score: number
  rawScore: number
  confidence: Confidence
  evidence: EvidenceLine[]
  against: EvidenceLine[]
  pending: QuestionId[]
  actions: Action[]
  offsetBy?: { hyp: HypId; score: number }
}

export interface PlanStep {
  action: Action
  from: Finding
}

export interface Diagnosis {
  side: Side
  findings: Finding[]
  /** Findings above the reporting threshold, best first. */
  reported: Finding[]
  plan: PlanStep[]
  next?: PlanStep
  questions: QuestionId[]
  /** Frame position after applying the alignment steps in the plan. */
  proposedFrame?: FramePosition
  redFlags: string[]
  /** 0–1, how much of the relevant input was answered. */
  completeness: number
}
