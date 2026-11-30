import { SIZE_OPTIONS } from '../domain/bont'
import { BOOTS, EU_SIZES, type BootId, type WheelSetup } from '../domain/equipment'
import { MAX_PINS, PIN_RANGE, PIN_VIEWS } from '../domain/pins'
import type {
  Bump,
  LaceTension,
  Lacing,
  Moment,
  Onset,
  Sensation,
  Side,
  Tri,
  ZoneId,
} from '../domain/types'
import { ZONES } from '../domain/zones'
import type { Confidence } from '../engine/types'
import {
  CAUSES,
  NOTE_MAX,
  RESULTS,
  SCHEMA_VERSION,
  type Cause,
  type Outcome,
  type OutcomeResult,
  type Submission,
  type SubmittedFinding,
  type SubmittedFoot,
  type SubmittedMark,
  type SubmittedPin,
} from './schema'

/** An array literal that must list every member of the union T (compile error otherwise). */
const every =
  <T extends string | number>() =>
  <const A extends readonly T[]>(values: A & ([T] extends [A[number]] ? unknown : never)) =>
    values

const ZONE_IDS = ZONES.map((z) => z.id) as readonly ZoneId[]
const SENSATIONS = every<Sensation>()(['pressure', 'sharp', 'numb', 'burning', 'rubbing', 'cramp'])
const MOMENTS = every<Moment>()(['standing', 'straights', 'corners', 'pushoff'])
const ONSETS = every<Onset>()(['immediate', 'minutes', 'late'])
const BUMPS = every<Bump>()([
  'bunion',
  'tailors-bunion',
  'accessory-navicular',
  'haglund',
  'prominent-ankles',
  'hammer-toes',
  'wide-forefoot',
  'narrow-heel',
])
const LACINGS = every<Lacing>()(['standard', 'skip-instep', 'heel-lock'])
const TENSIONS = every<LaceTension>()(['even', 'tight-forefoot', 'tight-ankle', 'tight-all'])
const TRIS = every<Tri>()(['yes', 'no', 'unsure'])
const CONFIDENCES = every<Confidence>()(['strong', 'likely', 'possible', 'weak'])
const SIDES = every<Side>()(['L', 'R'])
const WHEELS = every<WheelSetup>()(['4x110', '3x125', '4x80'])
const MODELS = Object.keys(BOOTS) as BootId[]

const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/
const ID = /^[a-z0-9-]{1,60}$/
const ACTION_ID = /^[\w:\- .’']{1,120}$/

export type Validation = { ok: true; value: Submission } | { ok: false; errors: string[] }

/**
 * Checks an untrusted object against the schema and rebuilds it field by field,
 * so unknown keys are dropped. Used before every write and on every read of
 * shared data.
 */
export function validateSubmission(x: unknown): Validation {
  const errors: string[] = []
  const v = new Reader(errors)
  const o = v.obj(x, 'submission')
  if (!o) return { ok: false, errors }

  if (o.schemaVersion !== SCHEMA_VERSION) errors.push(`schemaVersion must be ${SCHEMA_VERSION}.`)
  const appVersion = v.str(o.appVersion, 'appVersion', { pattern: /^\d+\.\d+\.\d+$/ })
  const knowledgeVersion = v.str(o.knowledgeVersion, 'knowledgeVersion', { pattern: /^kb-[0-9a-f]{8}$/ })
  const createdMonth = v.str(o.createdMonth, 'createdMonth', { pattern: MONTH })

  const boot = v.obj(o.boot, 'boot') ?? {}
  const kind = v.optOneOf(boot.kind, 'boot.kind', ['speed', 'urban'] as const)
  const model = v.optOneOf(boot.model, 'boot.model', MODELS)
  if (!kind) errors.push('boot.kind is required.')
  if (!model) errors.push('boot.model is required.')
  if (kind && model && BOOTS[model].kind !== kind) errors.push('boot.model does not match boot.kind.')
  const skater = v.obj(o.skater, 'skater') ?? {}
  const technique = v.obj(skater.technique, 'skater.technique') ?? {}
  const feet = v.obj(o.feet, 'feet') ?? {}
  const why = v.obj(o.why, 'why') ?? {}
  const consent = v.obj(o.consent, 'consent') ?? {}

  for (const k of ['shareAnonymously', 'ageOver16', 'notMedical'] as const) {
    if (consent[k] !== true) errors.push(`consent.${k} must be agreed to.`)
  }

  const value: Submission = {
    schemaVersion: SCHEMA_VERSION,
    appVersion: appVersion ?? '',
    knowledgeVersion: knowledgeVersion ?? '',
    createdMonth: createdMonth ?? '',
    boot: {
      kind: kind ?? 'speed',
      model: model ?? 'bont-eclipse',
      urbanMount: v.optOneOf(boot.urbanMount, 'boot.urbanMount', ['ufs', 'two-point', 'trinity'] as const),
      size: v.optOneOf(
        boot.size,
        'boot.size',
        kind === 'urban' ? EU_SIZES : model === 'bont-semi-race-3' ? Array.from({ length: 27 }, (_, i) => 1 + i * 0.5) : SIZE_OPTIONS,
      ),
      wheels: v.optOneOf(boot.wheels, 'boot.wheels', WHEELS),
      heatMolded: v.optOneOf(boot.heatMolded, 'boot.heatMolded', ['never', 'once', 'multiple'] as const),
      sessions: v.optOneOf(boot.sessions, 'boot.sessions', ['few', 'some', 'many'] as const),
    },
    skater: {
      level: v.optOneOf(skater.level, 'skater.level', ['new', 'club', 'racing'] as const),
      insole: v.optOneOf(skater.insole, 'skater.insole', ['stock', 'support', 'custom'] as const),
      sock: v.optOneOf(skater.sock, 'skater.sock', ['none', 'thin', 'regular', 'thick'] as const),
      lacing: v.optOneOf(skater.lacing, 'skater.lacing', LACINGS),
      tension: v.optOneOf(skater.tension, 'skater.tension', TENSIONS),
      technique: {
        sitsBack: v.optOneOf(technique.sitsBack, 'skater.technique.sitsBack', TRIS),
        toePush: v.optOneOf(technique.toePush, 'skater.technique.toePush', TRIS),
        kneesIn: v.optOneOf(technique.kneesIn, 'skater.technique.kneesIn', TRIS),
        toeGrip: v.optOneOf(technique.toeGrip, 'skater.technique.toeGrip', TRIS),
        upright: v.optOneOf(technique.upright, 'skater.technique.upright', TRIS),
      },
    },
    feet: { L: readFoot(v, feet.L, 'feet.L'), R: readFoot(v, feet.R, 'feet.R') },
    why: {
      causes: v.list(why.causes, 'why.causes', (c, p) => v.oneOf(c, p, CAUSES), { max: CAUSES.length, unique: true }) as Cause[],
      note: v.optStr(why.note, 'why.note', { max: NOTE_MAX }),
    },
    outcomes: v.list(o.outcomes, 'outcomes', (x, p) => readOutcome(v, x, p), { max: 100 }) as Outcome[],
    consent: {
      shareAnonymously: consent.shareAnonymously === true,
      ageOver16: consent.ageOver16 === true,
      notMedical: consent.notMedical === true,
      version: v.int(consent.version, 'consent.version', 1, 1000) ?? 0,
    },
  }

  if (!value.feet.L.marks.length && !value.feet.R.marks.length) errors.push('At least one pain mark is needed.')

  return errors.length ? { ok: false, errors } : { ok: true, value: prune(value) }
}

function readFoot(v: Reader, x: unknown, path: string): SubmittedFoot {
  const o = v.obj(x, path) ?? {}
  const tests = v.obj(o.tests, `${path}.tests`) ?? {}
  const frame = v.obj(o.frame, `${path}.frame`) ?? {}
  const dx = v.obj(o.diagnosis, `${path}.diagnosis`) ?? {}
  return {
    // Rounded here too, so a modified client can't share more precise measurements than the app does.
    lengthMm: roundOpt(v.optNum(o.lengthMm, `${path}.lengthMm`, 150, 350), 5),
    widthMm: roundOpt(v.optNum(o.widthMm, `${path}.widthMm`, 60, 140), 2),
    arch: v.optOneOf(o.arch, `${path}.arch`, ['low', 'normal', 'high'] as const),
    instep: v.optOneOf(o.instep, `${path}.instep`, ['low', 'normal', 'high'] as const),
    bumps: o.bumps === undefined ? undefined : (v.list(o.bumps, `${path}.bumps`, (b, p) => v.oneOf(b, p, BUMPS), { max: BUMPS.length, unique: true }) as Bump[]),
    tests: {
      balanceTip: v.optOneOf(tests.balanceTip, `${path}.tests.balanceTip`, ['in', 'out', 'stable', 'unsure'] as const),
      ankleRoll: v.optOneOf(tests.ankleRoll, `${path}.tests.ankleRoll`, ['in', 'out', 'neutral', 'unsure'] as const),
      wear: v.optOneOf(tests.wear, `${path}.tests.wear`, ['front-inside', 'coned-inside', 'rear-first', 'even', 'unsure'] as const),
      heelLift: v.optOneOf(tests.heelLift, `${path}.tests.heelLift`, ['none', 'slight', 'clear'] as const),
      toeRoom: v.optOneOf(tests.toeRoom, `${path}.tests.toeRoom`, ['curled', 'touch', 'gap'] as const),
    },
    stretched:
      o.stretched === undefined ? undefined : (v.list(o.stretched, `${path}.stretched`, (z, p) => v.oneOf(z, p, ZONE_IDS), { max: ZONE_IDS.length, unique: true }) as ZoneId[]),
    frame: {
      frontMm: roundTo(v.num(frame.frontMm, `${path}.frame.frontMm`, -20, 20) ?? 0, 0.5),
      rearMm: roundTo(v.num(frame.rearMm, `${path}.frame.rearMm`, -20, 20) ?? 0, 0.5),
      foreAftMm: roundTo(v.num(frame.foreAftMm, `${path}.frame.foreAftMm`, -20, 20) ?? 0, 0.5),
    },
    marks: readMarks(v, o.marks, `${path}.marks`),
    diagnosis: {
      topFindings: v.list(dx.topFindings, `${path}.diagnosis.topFindings`, (f, p) => readFinding(v, f, p), { max: 5 }) as SubmittedFinding[],
      nextActionId: v.optStr(dx.nextActionId, `${path}.diagnosis.nextActionId`, { pattern: ACTION_ID }),
      redFlagCount: v.int(dx.redFlagCount, `${path}.diagnosis.redFlagCount`, 0, 20) ?? 0,
    },
  }
}

/** The same steps build.ts uses: one Bont size step for length, 2 mm for width, 0.5 mm for frame offsets. */
function roundTo(n: number, step: number): number {
  return Math.round(n / step) * step
}

function roundOpt(n: number | undefined, step: number): number | undefined {
  return n === undefined ? undefined : roundTo(n, step)
}

/** One mark per spot plus up to MAX_PINS pins, as the app allows. */
function readMarks(v: Reader, x: unknown, path: string): SubmittedMark[] {
  const marks = v.list(x, path, (m, p) => readMark(v, m, p), { max: ZONE_IDS.length + MAX_PINS }) as SubmittedMark[]
  if (marks.filter((m) => m.pin).length > MAX_PINS) v.fail(`${path} has more than ${MAX_PINS} pins.`)
  return marks
}

function readMark(v: Reader, x: unknown, path: string): SubmittedMark | undefined {
  const o = v.obj(x, path)
  if (!o) return undefined
  const severity = v.int(o.severity, `${path}.severity`, 1, 3)
  return {
    zone: v.oneOf(o.zone, `${path}.zone`, ZONE_IDS) as ZoneId,
    sensation: v.oneOf(o.sensation, `${path}.sensation`, SENSATIONS) as Sensation,
    severity: (severity ?? 1) as 1 | 2 | 3,
    moments: v.list(o.moments, `${path}.moments`, (m, p) => v.oneOf(m, p, MOMENTS), { max: MOMENTS.length, unique: true }) as Moment[],
    onset: v.oneOf(o.onset, `${path}.onset`, ONSETS) as Onset,
    where: v.optOneOf(o.where, `${path}.where`, ['below', 'on', 'above'] as const),
    pin: o.pin === undefined ? undefined : readPin(v, o.pin, `${path}.pin`),
  }
}

/** Out-of-range values are refused, not clamped. Rounding matches build.ts, so the server refuses anything finer. */
function readPin(v: Reader, x: unknown, path: string): SubmittedPin | undefined {
  const o = v.obj(x, path)
  if (!o) return undefined
  return {
    u: roundPin(v.num(o.u, `${path}.u`, ...PIN_RANGE.u) ?? 0, 100),
    v: roundPin(v.num(o.v, `${path}.v`, ...PIN_RANGE.v) ?? 0, 100),
    h: roundPin(v.num(o.h, `${path}.h`, ...PIN_RANGE.h) ?? 0, 1),
    view: v.oneOf(o.view, `${path}.view`, PIN_VIEWS) as SubmittedPin['view'],
  }
}

/** Rounds to 1/perUnit. Dividing (not multiplying by a step) gives exactly the number JSON would carry. */
export function roundPin(n: number, perUnit: number): number {
  return Math.round(n * perUnit) / perUnit + 0
}

function readFinding(v: Reader, x: unknown, path: string): SubmittedFinding | undefined {
  const o = v.obj(x, path)
  if (!o) return undefined
  return {
    id: v.str(o.id, `${path}.id`, { pattern: ID }) ?? '',
    score: v.num(o.score, `${path}.score`, -100, 100) ?? 0,
    confidence: v.oneOf(o.confidence, `${path}.confidence`, CONFIDENCES) as Confidence,
  }
}

function readOutcome(v: Reader, x: unknown, path: string): Outcome | undefined {
  const o = v.obj(x, path)
  if (!o) return undefined
  return {
    actionId: v.str(o.actionId, `${path}.actionId`, { pattern: ACTION_ID }) ?? '',
    title: v.str(o.title, `${path}.title`, { max: 200 }) ?? '',
    side: v.oneOf(o.side, `${path}.side`, SIDES) as Side,
    result: v.oneOf(o.result, `${path}.result`, RESULTS) as OutcomeResult,
    month: v.str(o.month, `${path}.month`, { pattern: MONTH }) ?? '',
  }
}

/** Drops undefined fields so stored documents stay small and JSON-clean. */
function prune<T>(x: T): T {
  return JSON.parse(JSON.stringify(x)) as T
}

class Reader {
  private errors: string[]
  constructor(errors: string[]) {
    this.errors = errors
  }

  fail(message: string) {
    this.errors.push(message)
  }

  obj(x: unknown, path: string): Record<string, unknown> | undefined {
    if (x && typeof x === 'object' && !Array.isArray(x)) return x as Record<string, unknown>
    this.errors.push(`${path} is missing or not an object.`)
    return undefined
  }

  str(x: unknown, path: string, opts: { max?: number; pattern?: RegExp } = {}): string | undefined {
    if (typeof x !== 'string') {
      this.errors.push(`${path} must be text.`)
      return undefined
    }
    if (opts.max !== undefined && x.length > opts.max) this.errors.push(`${path} is longer than ${opts.max} characters.`)
    if (opts.pattern && !opts.pattern.test(x)) this.errors.push(`${path} has an unexpected format.`)
    return x
  }

  optStr(x: unknown, path: string, opts: { max?: number; pattern?: RegExp } = {}): string | undefined {
    return x === undefined ? undefined : this.str(x, path, opts)
  }

  num(x: unknown, path: string, min: number, max: number): number | undefined {
    if (typeof x !== 'number' || !Number.isFinite(x) || x < min || x > max) {
      this.errors.push(`${path} must be a number from ${min} to ${max}.`)
      return undefined
    }
    return x
  }

  optNum(x: unknown, path: string, min: number, max: number): number | undefined {
    return x === undefined ? undefined : this.num(x, path, min, max)
  }

  int(x: unknown, path: string, min: number, max: number): number | undefined {
    const n = this.num(x, path, min, max)
    if (n !== undefined && !Number.isInteger(n)) {
      this.errors.push(`${path} must be a whole number.`)
      return undefined
    }
    return n
  }

  oneOf<T extends string | number>(x: unknown, path: string, allowed: readonly T[]): T | undefined {
    if (allowed.includes(x as T)) return x as T
    this.errors.push(`${path} has an unknown value.`)
    return undefined
  }

  optOneOf<T extends string | number>(x: unknown, path: string, allowed: readonly T[]): T | undefined {
    return x === undefined ? undefined : this.oneOf(x, path, allowed)
  }

  list<T>(x: unknown, path: string, item: (v: unknown, p: string) => T | undefined, opts: { max: number; unique?: boolean }): T[] {
    if (!Array.isArray(x)) {
      this.errors.push(`${path} must be a list.`)
      return []
    }
    if (x.length > opts.max) this.errors.push(`${path} has more than ${opts.max} items.`)
    const out = x.slice(0, opts.max).map((v, i) => item(v, `${path}[${i}]`)).filter((v): v is T => v !== undefined)
    if (opts.unique && new Set(out).size !== out.length) this.errors.push(`${path} has repeated items.`)
    return out
  }
}

/* ------------------------------------------------------------------ */
/* Notes                                                               */
/* ------------------------------------------------------------------ */

const EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi
const URL_RE = /\b(?:https?:\/\/|www\.)\S+/gi
const HANDLE = /(^|\s)@[A-Za-z0-9_.]{2,}/g
const DIGIT_RUN = /\+?\(?\d[\d\s().-]{5,}\d/g

/**
 * Removes the obvious contact details people sometimes type into a free-text
 * note: emails, links, @handles and phone-number-like digit runs (7+ digits).
 * Shorter numbers such as "265 mm" are kept.
 */
export function scrubNote(note: string): { text: string; removed: number } {
  let removed = 0
  const mark = () => {
    removed++
    return '[removed]'
  }
  const text = note
    .replace(EMAIL, mark)
    .replace(URL_RE, mark)
    .replace(HANDLE, (_m, lead: string) => `${lead}${mark()}`)
    .replace(DIGIT_RUN, (m) => (m.replace(/\D/g, '').length >= 7 ? mark() : m))
  return { text, removed }
}
