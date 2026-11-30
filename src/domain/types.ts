import type { BootId, SkateKind, UrbanMount, WheelSetup } from './equipment'
import type { ViewId } from './zones'

export type Side = 'L' | 'R'

/** Anatomical spots a skater can mark. See zones.ts for the catalogue. */
export type ZoneId =
  | 'toe-tips'
  | 'toe-tops'
  | 'met1'
  | 'met5'
  | 'met5-base'
  | 'ball'
  | 'navicular'
  | 'arch'
  | 'instep'
  | 'med-malleolus'
  | 'lat-malleolus'
  | 'heel-back'
  | 'achilles'
  | 'heel-sides'
  | 'heel-bottom'
  | 'cuff-front'
  | 'cuff-inner'
  | 'cuff-outer'

export type Sensation = 'pressure' | 'sharp' | 'numb' | 'burning' | 'rubbing' | 'cramp'

/** 1 = noticeable, 2 = distracting, 3 = have to stop or loosen */
export type Severity = 1 | 2 | 3

export type Moment = 'standing' | 'straights' | 'corners' | 'pushoff'

export type Onset = 'immediate' | 'minutes' | 'late'

export interface PainMark {
  id: string
  zone: ZoneId
  sensation: Sensation
  severity: Severity
  moments: Moment[]
  onset: Onset
  /** Ankle bones only: where on the bone it hurts, which tells you whether the pocket sits too high or low. */
  where?: 'below' | 'on' | 'above'
  /**
   * Set when the mark is a pin dropped on the 3D boot rather than one of the spots. `zone` is
   * then the spot nearest the pin, worked out when it was dropped, so the diagnosis reads the
   * pin as that spot.
   */
  pin?: PinPoint
}

/**
 * Where a pin sits, in the same anatomical terms as the spot catalogue (zones.ts), so the 3D
 * model and the drawing can both place it.
 */
export interface PinPoint {
  /** Fraction of foot length from the heel. */
  u: number
  /** Sideways, as a fraction of the foot's width: + = lateral (little-toe side). */
  v: number
  /** mm above the insole. */
  h: number
  /** The drawing view that looks most squarely at the surface where the pin was dropped. */
  view: ViewId
}

/**
 * Frame centreline position at each mount, in mm from Bont's baseline
 * (centre of heel → centre of 2nd toe).
 */
export interface FramePosition {
  /** + = toward the little toe (lateral), − = toward the big toe (medial) */
  frontMm: number
  rearMm: number
  /** + = frame slid toward the toe (more overhang in front) */
  foreAftMm: number
}

export type Tri = 'yes' | 'no' | 'unsure'

/** Answers that differ between the left and right foot. */
export interface FootAnswers {
  lengthMm?: number
  widthMm?: number
  arch?: 'low' | 'normal' | 'high'
  instep?: 'low' | 'normal' | 'high'
  /** undefined until answered; [] means "none" */
  bumps?: Bump[]
  ankleRoll?: 'in' | 'out' | 'neutral' | 'unsure'
  balanceTip?: 'in' | 'out' | 'stable' | 'unsure'
  wear?: 'front-inside' | 'coned-inside' | 'rear-first' | 'even' | 'unsure'
  heelLift?: 'none' | 'slight' | 'clear'
  toeRoom?: 'curled' | 'touch' | 'gap'
  stretched?: ZoneId[]
}

export type Bump =
  | 'bunion'
  | 'tailors-bunion'
  | 'accessory-navicular'
  | 'haglund'
  | 'prominent-ankles'
  | 'hammer-toes'
  | 'wide-forefoot'
  | 'narrow-heel'

export type Lacing = 'standard' | 'skip-instep' | 'heel-lock'
export type LaceTension = 'even' | 'tight-forefoot' | 'tight-ankle' | 'tight-all'

/** Answers about the skater and the skate that apply to both feet. */
export interface SkaterAnswers {
  /** Speed skates (Bont) or urban skates. Defaults to speed. */
  kind?: SkateKind
  boot?: BootId
  /** Urban skates only: how the frame is mounted. */
  urbanMount?: UrbanMount
  level?: 'new' | 'club' | 'racing'
  /** Bont mm size for speed boots, EU shoe size for urban skates. */
  bootSize?: number
  heatMolded?: 'never' | 'once' | 'multiple'
  sessions?: 'few' | 'some' | 'many'
  insole?: 'stock' | 'support' | 'custom'
  sock?: 'none' | 'thin' | 'regular' | 'thick'
  lacing?: Lacing
  tension?: LaceTension
  wheels?: WheelSetup
  /** Has the frame been set to the heel → 2nd-toe baseline? */
  frameSet?: 'factory' | 'baseline' | 'moved'
  /** Coach or video observations; each is optional. */
  sitsBack?: Tri
  toePush?: Tri
  kneesIn?: Tri
  toeGrip?: Tri
  upright?: Tri
}

export interface SessionState {
  version: 1
  isExample: boolean
  skater: SkaterAnswers
  feet: Record<Side, FootState>
  /** Changes the skater has made, newest last. */
  log?: LogEntry[]
}

export interface LogEntry {
  at: string
  side: Side
  actionId: string
  title: string
}

export interface FootState {
  answers: FootAnswers
  frame: FramePosition
  marks: PainMark[]
}
