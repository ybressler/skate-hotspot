import type { BootId, SkateKind, UrbanMount, WheelSetup } from '../domain/equipment'
import type {
  Bump,
  FootAnswers,
  FramePosition,
  LaceTension,
  Lacing,
  Moment,
  Onset,
  Sensation,
  Severity,
  Side,
  SkaterAnswers,
  Tri,
  ZoneId,
} from '../domain/types'
import type { ViewId } from '../domain/zones'
import type { Confidence } from '../engine/types'

/**
 * One contribution: where a skater hurts, what the engine concluded, what they
 * think the cause is, and whether the changes they made helped.
 *
 * Privacy by construction: no names, emails, contact details, exact dates or
 * device data. Measurements are rounded and dates are kept to the month.
 * See DATA.md for the reasoning behind each field.
 */

/** 2: boot carries the skate kind and model (v1 was Bont Eclipse only). */
export const SCHEMA_VERSION = 2
/** Bump when the app changes in a way that affects what gets collected. 0.3.0: marks can be pins. */
export const APP_VERSION = '0.3.0'
/** 3: one box covering all three conditions (v2 had three boxes). The record still keeps each condition. */
export const CONSENT_VERSION = 3
export const NOTE_MAX = 500
/** Per-contributor cap, keeps one contributor's document well under the 256 KiB limit. */
export const MAX_ENTRIES_PER_CONTRIBUTOR = 40

export const CAUSES = ['boot-shape', 'boot-size', 'frame', 'lacing', 'footbed', 'technique', 'not-sure'] as const
export type Cause = (typeof CAUSES)[number]

export const CAUSE_LABEL: Record<Cause, string> = {
  'boot-shape': 'The boot’s shape',
  'boot-size': 'The boot’s size',
  frame: 'Frame position',
  lacing: 'Lacing',
  footbed: 'Insole or footbed',
  technique: 'My technique',
  'not-sure': 'Not sure',
}

export const RESULTS = ['helped', 'partly', 'no-change', 'worse', 'too-early'] as const
export type OutcomeResult = (typeof RESULTS)[number]

export const RESULT_LABEL: Record<OutcomeResult, string> = {
  helped: 'Helped',
  partly: 'Partly',
  'no-change': 'No change',
  worse: 'Worse',
  'too-early': 'Too early to tell',
}

export interface SubmittedMark {
  /** For a pin, the spot nearest to it. */
  zone: ZoneId
  sensation: Sensation
  severity: Severity
  moments: Moment[]
  onset: Onset
  where?: 'below' | 'on' | 'above'
  /** Pins only: where it sits, coarser than the app keeps it (see SubmittedPin). */
  pin?: SubmittedPin
}

/**
 * A pin's position (PinPoint in domain/types.ts), rounded: u and v to 0.01 of the foot's length
 * and width (about 2.7 mm and 1 mm), h to the nearest mm.
 */
export interface SubmittedPin {
  u: number
  v: number
  h: number
  view: ViewId
}

export interface SubmittedFinding {
  id: string
  score: number
  confidence: Confidence
}

export interface SubmittedFoot {
  /** Rounded to the nearest 5 mm (the width of one Bont size). */
  lengthMm?: number
  /** Rounded to the nearest 2 mm. */
  widthMm?: number
  arch?: FootAnswers['arch']
  instep?: FootAnswers['instep']
  bumps?: Bump[]
  tests: {
    balanceTip?: FootAnswers['balanceTip']
    ankleRoll?: FootAnswers['ankleRoll']
    wear?: FootAnswers['wear']
    heelLift?: FootAnswers['heelLift']
    toeRoom?: FootAnswers['toeRoom']
  }
  stretched?: ZoneId[]
  /** mm from Bont's baseline, rounded to 0.5 mm. */
  frame: FramePosition
  marks: SubmittedMark[]
  diagnosis: {
    topFindings: SubmittedFinding[]
    nextActionId?: string
    redFlagCount: number
  }
}

export interface Outcome {
  actionId: string
  title: string
  side: Side
  result: OutcomeResult
  /** YYYY-MM the change was made. */
  month: string
}

export interface Submission {
  schemaVersion: typeof SCHEMA_VERSION
  appVersion: string
  /** Fingerprint of the rules that produced `diagnosis`, so data can be tied to a rule version. */
  knowledgeVersion: string
  /** YYYY-MM only. */
  createdMonth: string
  boot: {
    kind: SkateKind
    model: BootId
    urbanMount?: UrbanMount
    /** Bont mm size for speed boots, EU size for urban skates. */
    size?: number
    wheels?: WheelSetup
    heatMolded?: SkaterAnswers['heatMolded']
    sessions?: SkaterAnswers['sessions']
  }
  skater: {
    level?: SkaterAnswers['level']
    insole?: SkaterAnswers['insole']
    sock?: SkaterAnswers['sock']
    lacing?: Lacing
    tension?: LaceTension
    technique: {
      sitsBack?: Tri
      toePush?: Tri
      kneesIn?: Tri
      toeGrip?: Tri
      upright?: Tri
    }
  }
  feet: Record<Side, SubmittedFoot>
  why: {
    causes: Cause[]
    note?: string
  }
  outcomes: Outcome[]
  consent: {
    shareAnonymously: boolean
    ageOver16: boolean
    notMedical: boolean
    version: number
  }
}

export interface StoredSubmission {
  id: string
  submission: Submission
}

/** What the contribute form collects on top of the fitting session. */
export interface ContributionInput {
  causes: Cause[]
  note?: string
  /** Outcome per change-log entry, keyed by `outcomeKey(entry)`. Unanswered entries are left out. */
  outcomes: Record<string, OutcomeResult>
  consent: { shareAnonymously: boolean; ageOver16: boolean; notMedical: boolean }
  /** Injected so building is deterministic. Only the month is kept. */
  now: Date
}

export function outcomeKey(entry: { at: string; actionId: string; side: Side }): string {
  return `${entry.side}|${entry.actionId}|${entry.at}`
}

export function monthOf(d: Date): string {
  return `${d.getUTCFullYear()}-${String(d.getUTCMonth() + 1).padStart(2, '0')}`
}
