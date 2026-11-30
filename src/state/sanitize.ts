import { BOOTS, normalizeSkater, type BootId, type SkateKind, type UrbanMount, type WheelSetup } from '../domain/equipment'
import { MAX_PINS, PIN_RANGE, PIN_VIEWS } from '../domain/pins'
import type {
  Bump,
  FootAnswers,
  FootState,
  LaceTension,
  Lacing,
  LogEntry,
  Moment,
  Onset,
  PainMark,
  PinPoint,
  Sensation,
  SessionState,
  Side,
  SkaterAnswers,
  Tri,
  ZoneId,
} from '../domain/types'
import { ZONES } from '../domain/zones'

/**
 * Rebuilds a saved session from untrusted JSON (localStorage can hold anything: an old
 * version, a hand edit, another app's data). Every field is checked against its type,
 * numbers are clamped to the ranges the UI offers, lists are capped, and unknown keys
 * are dropped. Returns undefined when the value isn't a session at all.
 */

/** An array literal that must list every member of the union T (compile error otherwise). */
const every =
  <T extends string | number>() =>
  <const A extends readonly T[]>(values: A & ([T] extends [A[number]] ? unknown : never)) =>
    values

const ZONE_IDS = ZONES.map((z) => z.id) as readonly ZoneId[]
const SENSATIONS = every<Sensation>()(['pressure', 'sharp', 'numb', 'burning', 'rubbing', 'cramp'])
const MOMENTS = every<Moment>()(['standing', 'straights', 'corners', 'pushoff'])
const ONSETS = every<Onset>()(['immediate', 'minutes', 'late'])
const BUMPS = every<Bump>()(['bunion', 'tailors-bunion', 'accessory-navicular', 'haglund', 'prominent-ankles', 'hammer-toes', 'wide-forefoot', 'narrow-heel'])
const LACINGS = every<Lacing>()(['standard', 'skip-instep', 'heel-lock'])
const TENSIONS = every<LaceTension>()(['even', 'tight-forefoot', 'tight-ankle', 'tight-all'])
const TRIS = every<Tri>()(['yes', 'no', 'unsure'])
const KINDS = every<SkateKind>()(['speed', 'urban'])
const MOUNTS = every<UrbanMount>()(['ufs', 'two-point', 'trinity'])
const WHEELS = every<WheelSetup>()(['4x110', '3x125', '4x80'])
const BOOT_IDS = Object.keys(BOOTS) as BootId[]

/** Generous caps: one mark per spot plus a few pins, a long fitting history. */
export const LIMITS = { marks: ZONE_IDS.length + MAX_PINS, pins: MAX_PINS, log: 200, text: 200 } as const

type Rec = Record<string, unknown>
const isRec = (x: unknown): x is Rec => typeof x === 'object' && x !== null && !Array.isArray(x)

function oneOf<T>(v: unknown, allowed: readonly T[]): T | undefined {
  return allowed.includes(v as T) ? (v as T) : undefined
}

/** Clamps to [min, max]; `perUnit` rounds to that many steps per unit (10 → 0.1 mm). */
function num(v: unknown, min: number, max: number, perUnit = 0): number | undefined {
  if (typeof v !== 'number' || !Number.isFinite(v)) return undefined
  const c = Math.min(max, Math.max(min, v))
  return perUnit ? Math.round(c * perUnit) / perUnit : c
}

function list<T>(v: unknown, allowed: readonly T[], max: number): T[] | undefined {
  if (!Array.isArray(v)) return undefined
  return [...new Set(v.filter((x) => allowed.includes(x as T)) as T[])].slice(0, max)
}

function text(v: unknown, max: number = LIMITS.text): string | undefined {
  return typeof v === 'string' && v.length > 0 ? v.slice(0, max) : undefined
}

/** Drops undefined values so the result matches what the app itself would save. */
function compact<T extends object>(o: T): T {
  return Object.fromEntries(Object.entries(o).filter(([, v]) => v !== undefined)) as T
}

function skater(v: unknown): SkaterAnswers {
  const s = isRec(v) ? v : {}
  return normalizeSkater(
    compact<SkaterAnswers>({
      kind: oneOf(s.kind, KINDS),
      boot: oneOf(s.boot, BOOT_IDS),
      urbanMount: oneOf(s.urbanMount, MOUNTS),
      level: oneOf(s.level, ['new', 'club', 'racing'] as const),
      bootSize: num(s.bootSize, 1, 400),
      heatMolded: oneOf(s.heatMolded, ['never', 'once', 'multiple'] as const),
      sessions: oneOf(s.sessions, ['few', 'some', 'many'] as const),
      insole: oneOf(s.insole, ['stock', 'support', 'custom'] as const),
      sock: oneOf(s.sock, ['none', 'thin', 'regular', 'thick'] as const),
      lacing: oneOf(s.lacing, LACINGS),
      tension: oneOf(s.tension, TENSIONS),
      wheels: oneOf(s.wheels, WHEELS),
      frameSet: oneOf(s.frameSet, ['factory', 'baseline', 'moved'] as const),
      sitsBack: oneOf(s.sitsBack, TRIS),
      toePush: oneOf(s.toePush, TRIS),
      kneesIn: oneOf(s.kneesIn, TRIS),
      toeGrip: oneOf(s.toeGrip, TRIS),
      upright: oneOf(s.upright, TRIS),
    }),
  )
}

function answers(v: unknown): FootAnswers {
  const a = isRec(v) ? v : {}
  return compact<FootAnswers>({
    lengthMm: num(a.lengthMm, 180, 340, 1),
    widthMm: num(a.widthMm, 70, 130, 1),
    arch: oneOf(a.arch, ['low', 'normal', 'high'] as const),
    instep: oneOf(a.instep, ['low', 'normal', 'high'] as const),
    bumps: list(a.bumps, BUMPS, BUMPS.length),
    ankleRoll: oneOf(a.ankleRoll, ['in', 'out', 'neutral', 'unsure'] as const),
    balanceTip: oneOf(a.balanceTip, ['in', 'out', 'stable', 'unsure'] as const),
    wear: oneOf(a.wear, ['front-inside', 'coned-inside', 'rear-first', 'even', 'unsure'] as const),
    heelLift: oneOf(a.heelLift, ['none', 'slight', 'clear'] as const),
    toeRoom: oneOf(a.toeRoom, ['curled', 'touch', 'gap'] as const),
    stretched: list(a.stretched, ZONE_IDS, ZONE_IDS.length),
  })
}

const MARK_ID = /^[A-Za-z0-9_-]{1,32}$/

/** A pin's position, clamped to the boot and rounded to 0.001 of the foot and 0.1 mm; undefined if it isn't one. */
function pin(v: unknown): PinPoint | undefined {
  if (!isRec(v)) return undefined
  const u = num(v.u, ...PIN_RANGE.u, 1000)
  const w = num(v.v, ...PIN_RANGE.v, 1000)
  const h = num(v.h, ...PIN_RANGE.h, 10)
  const view = oneOf(v.view, PIN_VIEWS)
  return u === undefined || w === undefined || h === undefined || !view ? undefined : { u, v: w, h, view }
}

function marks(v: unknown): PainMark[] {
  if (!Array.isArray(v)) return []
  const seen = new Set<ZoneId>()
  const ids = new Set<string>()
  let pins = 0
  const out: PainMark[] = []
  for (const raw of v) {
    if (out.length >= LIMITS.marks) break
    if (!isRec(raw)) continue
    const zone = oneOf(raw.zone, ZONE_IDS)
    if (!zone) continue
    // A pin with a broken position is dropped: its spot was only ever "nearest to the pin".
    const at = raw.pin === undefined ? undefined : pin(raw.pin)
    if (raw.pin !== undefined && !at) continue
    if (at) {
      if (pins >= LIMITS.pins) continue
      pins++
    } else {
      // One mark per spot, as the app enforces; pins near a spot don't count.
      if (seen.has(zone)) continue
      seen.add(zone)
    }
    // Ids pick marks out for selection and removal, so they must be unique.
    let id = typeof raw.id === 'string' && MARK_ID.test(raw.id) ? raw.id : `${at ? 'p' : 'm'}${out.length}-${zone}`
    for (let n = 2; ids.has(id); n++) id = `${at ? 'p' : 'm'}${out.length}-${n}`
    ids.add(id)
    out.push(
      compact<PainMark>({
        id,
        zone,
        sensation: oneOf(raw.sensation, SENSATIONS) ?? 'pressure',
        severity: (num(raw.severity, 1, 3, 1) ?? 2) as PainMark['severity'],
        moments: list(raw.moments, MOMENTS, MOMENTS.length) ?? [],
        onset: oneOf(raw.onset, ONSETS) ?? 'minutes',
        where: oneOf(raw.where, ['below', 'on', 'above'] as const),
        pin: at,
      }),
    )
  }
  return out
}

function foot(v: unknown): FootState {
  const f = isRec(v) ? v : {}
  const fr = isRec(f.frame) ? f.frame : {}
  return {
    answers: answers(f.answers),
    frame: {
      frontMm: num(fr.frontMm, -12, 6, 10) ?? 0,
      rearMm: num(fr.rearMm, -6, 6, 10) ?? 0,
      foreAftMm: num(fr.foreAftMm, -8, 8, 10) ?? 0,
    },
    marks: marks(f.marks),
  }
}

function log(v: unknown): LogEntry[] | undefined {
  if (!Array.isArray(v)) return undefined
  const out: LogEntry[] = []
  for (const raw of v.slice(-LIMITS.log)) {
    if (!isRec(raw)) continue
    const at = text(raw.at, 40)
    const side = oneOf<Side>(raw.side, ['L', 'R'])
    const actionId = text(raw.actionId, 120)
    const title = text(raw.title)
    if (!at || Number.isNaN(Date.parse(at)) || !side || !actionId || !title) continue
    out.push({ at, side, actionId, title })
  }
  return out
}

export function sanitizeSession(x: unknown): SessionState | undefined {
  if (!isRec(x) || x.version !== 1 || !isRec(x.feet)) return undefined
  return compact<SessionState>({
    version: 1,
    isExample: x.isExample === true,
    skater: skater(x.skater),
    feet: { L: foot(x.feet.L), R: foot(x.feet.R) },
    log: log(x.log),
  })
}
