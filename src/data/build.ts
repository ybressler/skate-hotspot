import type { FootState, SessionState, Side } from '../domain/types'
import { diagnose } from '../engine/engine'
import { knowledgeFingerprint } from './fingerprint'
import {
  APP_VERSION,
  CONSENT_VERSION,
  NOTE_MAX,
  SCHEMA_VERSION,
  monthOf,
  outcomeKey,
  type ContributionInput,
  type Outcome,
  type Submission,
  type SubmittedFoot,
} from './schema'
import { roundPin, scrubNote } from './validate'
import { bootOf, wheelsOf } from '../domain/equipment'

/**
 * Turns a fitting session plus the contribute form into a submission.
 * Pure and deterministic for the same session, input and `now`. Copies only
 * whitelisted fields, rounds measurements and keeps dates to the month.
 */
export function buildSubmission(session: SessionState, input: ContributionInput): Submission {
  const s = session.skater
  const note = input.note?.trim() ? scrubNote(input.note.trim()).text.slice(0, NOTE_MAX) : undefined
  const outcomes: Outcome[] = (session.log ?? []).flatMap((e) => {
    const result = input.outcomes[outcomeKey(e)]
    if (!result) return []
    return [{ actionId: e.actionId, title: e.title.slice(0, 200), side: e.side, result, month: monthOfIso(e.at, input.now) }]
  })

  return {
    schemaVersion: SCHEMA_VERSION,
    appVersion: APP_VERSION,
    knowledgeVersion: knowledgeFingerprint(),
    createdMonth: monthOf(input.now),
    boot: {
      kind: bootOf(s).kind,
      model: bootOf(s).id,
      urbanMount: bootOf(s).kind === 'urban' ? s.urbanMount : undefined,
      size: s.bootSize,
      wheels: wheelsOf(s),
      heatMolded: s.heatMolded,
      sessions: s.sessions,
    },
    skater: {
      level: s.level,
      insole: s.insole,
      sock: s.sock,
      lacing: s.lacing,
      tension: s.tension,
      technique: { sitsBack: s.sitsBack, toePush: s.toePush, kneesIn: s.kneesIn, toeGrip: s.toeGrip, upright: s.upright },
    },
    feet: { L: foot(session, 'L'), R: foot(session, 'R') },
    why: { causes: [...new Set(input.causes)], note },
    outcomes,
    consent: { ...input.consent, version: CONSENT_VERSION },
  }
}

function foot(session: SessionState, side: Side): SubmittedFoot {
  const f: FootState = session.feet[side]
  const a = f.answers
  const dx = diagnose(session, side)
  return {
    lengthMm: a.lengthMm === undefined ? undefined : roundTo(a.lengthMm, 5),
    widthMm: a.widthMm === undefined ? undefined : roundTo(a.widthMm, 2),
    arch: a.arch,
    instep: a.instep,
    bumps: a.bumps ? [...a.bumps] : undefined,
    tests: { balanceTip: a.balanceTip, ankleRoll: a.ankleRoll, wear: a.wear, heelLift: a.heelLift, toeRoom: a.toeRoom },
    stretched: a.stretched ? [...a.stretched] : undefined,
    frame: {
      frontMm: roundTo(f.frame.frontMm, 0.5),
      rearMm: roundTo(f.frame.rearMm, 0.5),
      foreAftMm: roundTo(f.frame.foreAftMm, 0.5),
    },
    marks: f.marks.map((m) => ({
      zone: m.zone,
      sensation: m.sensation,
      severity: m.severity,
      moments: [...m.moments],
      onset: m.onset,
      where: m.where,
      pin: m.pin && { u: roundPin(m.pin.u, 100), v: roundPin(m.pin.v, 100), h: roundPin(m.pin.h, 1), view: m.pin.view },
    })),
    diagnosis: {
      topFindings: dx.reported.slice(0, 5).map((r) => ({ id: r.hyp.id, score: r.score, confidence: r.confidence })),
      nextActionId: dx.next?.action.id,
      redFlagCount: dx.redFlags.length,
    },
  }
}

function roundTo(n: number, step: number): number {
  return Math.round(n / step) * step
}

function monthOfIso(iso: string, fallback: Date): string {
  const d = new Date(iso)
  return Number.isNaN(d.getTime()) ? monthOf(fallback) : monthOf(d)
}
