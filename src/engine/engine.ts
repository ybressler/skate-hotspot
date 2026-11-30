import type { FootAnswers, FramePosition, SessionState, Side, SkaterAnswers, ZoneId } from '../domain/types'
import { analyseSizing } from '../domain/sizing'
import { bootOf } from '../domain/equipment'
import { HYPOTHESES } from './knowledge'
import { RED_FLAGS } from './redflags'
import type {
  Confidence,
  Ctx,
  Diagnosis,
  EvidenceLine,
  Finding,
  Hypothesis,
  PlanStep,
  QuestionId,
  Rule,
} from './types'

/** Score thresholds. Weights: 3 = strong evidence, 2 = moderate, 1 = weak, negative = against. */
export const THRESHOLD = { strong: 7, likely: 5, possible: 3 } as const

export function confidenceOf(score: number): Confidence {
  if (score >= THRESHOLD.strong) return 'strong'
  if (score >= THRESHOLD.likely) return 'likely'
  if (score >= THRESHOLD.possible) return 'possible'
  return 'weak'
}

export function buildContext(session: SessionState, side: Side): Ctx {
  const foot = session.feet[side]
  const other = session.feet[side === 'L' ? 'R' : 'L']
  const marks = foot.marks
  const at = (...zones: ZoneId[]) => marks.filter((m) => zones.includes(m.zone))
  return {
    side,
    session,
    skater: session.skater,
    boot: bootOf(session.skater),
    foot,
    answers: foot.answers,
    other,
    sizing: analyseSizing(session.skater, foot.answers),
    marks,
    at,
    has: (...zones) => at(...zones).length > 0,
    sev: (...zones) => at(...zones).reduce((m, k) => Math.max(m, k.severity), 0),
    answered: (q) => isAnswered(q, session.skater, foot.answers),
  }
}

/**
 * "Not sure" counts as answered: the skater has seen the question, so we stop asking,
 * and rules that test for a specific value simply don't fire.
 */
export function isAnswered(q: QuestionId, skater: SkaterAnswers, answers: FootAnswers): boolean {
  if (q === 'frame') return true // always has a value; 0 = Bont baseline
  const [scope, key] = q.split('.') as ['foot' | 'skater', string]
  const value =
    scope === 'foot'
      ? (answers as unknown as Record<string, unknown>)[key]
      : (skater as unknown as Record<string, unknown>)[key]
  if (key === 'bumps' || key === 'stretched') return Array.isArray(value)
  return value !== undefined && value !== null && value !== ''
}

function evaluate(h: Hypothesis, c: Ctx): Omit<Finding, 'score' | 'confidence' | 'actions'> {
  const evidence: EvidenceLine[] = []
  const against: EvidenceLine[] = []
  const pending: QuestionId[] = []
  let raw = 0
  for (const rule of h.rules) {
    const missing = asks(rule).filter((q) => !c.answered(q))
    if (missing.length) {
      for (const q of missing) if (!pending.includes(q)) pending.push(q)
      continue
    }
    if (!rule.test(c)) continue
    raw += rule.weight
    const text = typeof rule.because === 'function' ? rule.because(c) : rule.because
    ;(rule.weight >= 0 ? evidence : against).push({ weight: rule.weight, text })
  }
  evidence.sort((a, b) => b.weight - a.weight)
  against.sort((a, b) => a.weight - b.weight)
  return { hyp: h, rawScore: raw, evidence, against, pending }
}

/** Deterministic: same input always gives the same ranked output. */
export function diagnose(session: SessionState, side: Side): Diagnosis {
  const c = buildContext(session, side)

  const partial = HYPOTHESES.filter((h) => h.gate(c)).map((h) => evaluate(h, c))
  const byId = new Map(partial.map((p) => [p.hyp.id, p]))

  // Opposing hypotheses (e.g. frame too medial vs too lateral) offset each other by half.
  const findings: Finding[] = partial.map((p) => {
    let score = p.rawScore
    let offsetBy: Finding['offsetBy']
    const opp = p.hyp.opposes ? byId.get(p.hyp.opposes) : undefined
    if (opp && opp.rawScore > 0 && p.rawScore > 0) {
      score = p.rawScore - opp.rawScore / 2
      offsetBy = { hyp: opp.hyp.id, score: opp.rawScore }
    }
    score = Math.round(score * 2) / 2
    return {
      ...p,
      score,
      confidence: confidenceOf(score),
      actions: [],
      offsetBy,
    }
  })

  findings.sort(
    (a, b) => b.score - a.score || a.hyp.priority - b.hyp.priority || a.hyp.id.localeCompare(b.hyp.id),
  )

  const reported = findings.filter((f) => f.score >= THRESHOLD.possible)
  for (const f of reported) f.actions = f.hyp.actions(c, f.score)

  const plan = buildPlan(reported)
  const next = pickNext(plan, reported)
  const proposedFrame = applyFrame(c.foot.frame, plan)
  const questions = sharpeningQuestions(findings)
  const redFlags = RED_FLAGS.filter((r) => r.test(c)).map((r) => r.text)

  return {
    side,
    findings,
    reported,
    plan,
    next,
    questions,
    proposedFrame,
    redFlags,
    completeness: completeness(c),
  }
}

function buildPlan(reported: Finding[]): PlanStep[] {
  const seen = new Set<string>()
  const steps: PlanStep[] = []
  for (const f of reported) {
    for (const action of f.actions) {
      if (seen.has(action.id)) continue
      seen.add(action.id)
      steps.push({ action, from: f })
    }
  }
  // Stage first, then the strength of the finding behind it; stable for ties.
  return steps
    .map((s, i) => ({ s, i }))
    .sort((a, b) => a.s.action.stage - b.s.action.stage || b.s.from.score - a.s.from.score || a.i - b.i)
    .map(({ s }) => s)
}

/**
 * The one change to make next. Professional fitters change one variable at a time,
 * cheapest plausible fix first: among actions whose finding is within 2 points of the
 * top finding, take the earliest stage. Stage 0 checks only win when they are the top finding.
 */
function pickNext(plan: PlanStep[], reported: Finding[]): PlanStep | undefined {
  if (!reported.length) return undefined
  const top = reported[0].score
  const candidates = plan.filter((s) => s.from.score >= top - 2 && s.action.stage !== 5)
  const pool = candidates.length ? candidates : plan
  return [...pool].sort((a, b) => {
    const aStage = a.action.stage === 0 && a.from !== reported[0] ? 9 : a.action.stage
    const bStage = b.action.stage === 0 && b.from !== reported[0] ? 9 : b.action.stage
    return aStage - bStage || b.from.score - a.from.score
  })[0]
}

function applyFrame(frame: FramePosition, plan: PlanStep[]): FramePosition | undefined {
  // Only the first lateral move and the first fore/aft move: one change at a time.
  const lateral = plan.find((s) => s.action.frameDelta && (s.action.frameDelta.frontMm || s.action.frameDelta.rearMm))
  const foreAft = plan.find((s) => s.action.frameDelta?.foreAftMm)
  if (!lateral && !foreAft) return undefined
  return {
    frontMm: round(frame.frontMm + (lateral?.action.frameDelta?.frontMm ?? 0)),
    rearMm: round(frame.rearMm + (lateral?.action.frameDelta?.rearMm ?? 0)),
    foreAftMm: round(frame.foreAftMm + (foreAft?.action.frameDelta?.foreAftMm ?? 0)),
  }
}

/**
 * Questions that would most change the ranking: unanswered inputs read by rules of
 * the leading findings, weighted by rule strength and how close the finding is to the top.
 */
function sharpeningQuestions(findings: Finding[]): QuestionId[] {
  const live = findings.filter((f) => f.score > 0).slice(0, 6)
  if (!live.length) return []
  const top = live[0].score
  const value = new Map<QuestionId, number>()
  for (const f of live) {
    const closeness = 1 / (1 + Math.max(0, top - f.score))
    for (const rule of f.hyp.rules) {
      const missing = asks(rule).filter((q) => f.pending.includes(q))
      // A rule needing several answers spreads its value across them.
      for (const q of missing) value.set(q, (value.get(q) ?? 0) + (Math.abs(rule.weight) * closeness) / missing.length)
    }
  }
  return [...value.entries()]
    .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
    .slice(0, 4)
    .map(([q]) => q)
}

const CORE_QUESTIONS: QuestionId[] = [
  'foot.lengthMm',
  'foot.widthMm',
  'skater.bootSize',
  'foot.ankleRoll',
  'foot.heelLift',
  'foot.toeRoom',
  'skater.heatMolded',
  'skater.lacing',
  'skater.insole',
  'skater.level',
]

function completeness(c: Ctx): number {
  const answered = CORE_QUESTIONS.filter((q) => c.answered(q)).length
  const marksDetailed = c.marks.length ? c.marks.filter((m) => m.moments.length > 0).length / c.marks.length : 0
  return (answered + marksDetailed * 2) / (CORE_QUESTIONS.length + 2)
}

function asks(rule: Rule): QuestionId[] {
  return rule.ask === undefined ? [] : Array.isArray(rule.ask) ? rule.ask : [rule.ask]
}

function round(n: number) {
  return Math.round(n * 10) / 10
}
