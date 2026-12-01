import type { SkaterAnswers } from './types'

/**
 * The skates a skater can choose: a Bont inline speed boot, or urban skates.
 * Everything that depends on the equipment (sizing, molding method, how the frame
 * adjusts, the drawing, the 3D model) reads it from here.
 */

export type SkateKind = 'speed' | 'urban'
export type BootId = 'bont-semi-race-3' | 'bont-eclipse' | 'bont-slipstream' | 'bont-vaypor-7' | 'urban'
export type WheelSetup = '4x110' | '3x125' | '4x80'

export interface WheelSpec {
  count: number
  /** Wheel diameter, mm. */
  d: number
  /**
   * Axle-to-axle spacing, mm. Four-wheel frames pack the wheels about 3 mm apart. Three-wheel
   * 3×125 race frames are as long as a 4×110 one (Bont CXXV 12.8", Supercell 13.0"; Powerslide
   * quotes a 330 mm wheelbase), which leaves about 4 cm between wheels.
   */
  pitch: number
  /**
   * How far the top of the frame stands above the wheels, mm. A 3×125 frame is low-deck: the
   * sole only just clears the middle wheel, and the end wheels rise beside the toe and heel.
   */
  deck: number
  label: string
}

export const WHEELS: Record<WheelSetup, WheelSpec> = {
  '4x110': { count: 4, d: 110, pitch: 113, deck: 18, label: '4×110' },
  '3x125': { count: 3, d: 125, pitch: 165, deck: 6, label: '3×125' },
  '4x80': { count: 4, d: 80, pitch: 83, deck: 22, label: '4×80' },
}

export type MoldMethod = 'oven' | 'heat-gun' | 'liner' | 'none'
/** Urban frame mounts differ in whether the frame can shift sideways. */
export type UrbanMount = 'ufs' | 'two-point' | 'trinity'

export interface BootProfile {
  id: BootId
  kind: SkateKind
  /** Full name, e.g. "Bont Eclipse". */
  name: string
  /** Short name used in headings, e.g. "Eclipse". */
  short: string
  blurb: string
  shell: 'carbon' | 'plastic'
  mold: {
    method: MoldMethod
    tempC?: number
    tempF?: number
    minutes?: string
    /** Caveat shown with every molding step. */
    caution: string
  }
  mount: {
    /** How the frame position is changed sideways, or false if it can't be. */
    lateral: false | 'slider' | 'frame-slots'
    spacing: (size?: number) => number
    label: string
  }
  cuff: 'low' | 'mid' | 'high'
  /** bont-mm: Bont's 2026 chart; bont-legacy: Bont's older chart (not built in); eu: shoe size. */
  sizing: 'bont-mm' | 'bont-legacy' | 'eu'
  /** Width availability, in words. */
  widths: string
  wheels: WheelSetup[]
  stockInsole?: string
  /** Bont describes the cuff as narrow and close-wrapping. */
  narrowCuff?: boolean
  /** How much the heel area reshapes when molded. */
  heelReshapes: 'normal' | 'limited'
  /** The stock colourway and trim, as in the maker's product photos. Only the 3D view reads it. */
  look: BootLook
  sources: string[]
}

/**
 * How a stock boot looks. Colours are the stock colourway; the 3D view draws each boot from this
 * and the mount (exposed mounting blocks show under the sole).
 */
export interface BootLook {
  /** The maker's name for the colourway. */
  colourway: string
  /** Outer skin over the toes and sides, and its finish. */
  upper: string
  finish: 'pearl' | 'holo' | 'gloss' | 'matte'
  /** Carbon base and heel counter (urban: the plastic shell), and the weave it shows. */
  carbon: string
  weave: 'twill' | 'silver' | 'forged' | 'none'
  /** Collar padding, tongue, lining and straps. */
  padding: string
  laces: string
  /** Stitching and buckle levers. */
  trim: string
  /** A rigid plastic cuff over the ankle, closed by its own strap and buckle (Semi Race III). */
  plasticCuff?: string
  /** A rubber protector over the toe. */
  toeCap?: boolean
  /** A lace cover over the instep, in the padding colour (Slipstream). */
  laceCover?: boolean
}

const bontMount = (size?: number) => (size !== undefined && size <= 215 ? 165 : 195)

export const BOOTS: Record<BootId, BootProfile> = {
  'bont-semi-race-3': {
    id: 'bont-semi-race-3',
    kind: 'speed',
    name: 'Bont Semi Race III',
    short: 'Semi Race III',
    blurb: 'Distance boot between race and recreational, with a rigid plastic cuff and buckles.',
    shell: 'carbon',
    mold: {
      method: 'none',
      caution: 'Bont lists the Semi Race III as not heat-moldable, so fit changes come from padding, insoles and lacing.',
    },
    mount: { lateral: 'slider', spacing: () => 195, label: 'Sliding inserts (sideways and fore-aft)' },
    cuff: 'mid',
    sizing: 'bont-legacy',
    widths: 'Single width; testers say it runs wide',
    wheels: ['4x110', '3x125'],
    heelReshapes: 'limited',
    look: {
      colourway: 'Black',
      upper: '#2a2d31',
      finish: 'matte',
      carbon: '#2b3036',
      weave: 'twill',
      padding: '#16181b',
      laces: '#141619',
      trim: '#7d848c',
      plasticCuff: '#1d2024',
      toeCap: true,
    },
    sources: ['IW-SR3', 'RLE-SR3', 'BONT-SIZING-OLD'],
  },
  'bont-eclipse': {
    id: 'bont-eclipse',
    kind: 'speed',
    name: 'Bont Eclipse',
    short: 'Eclipse',
    blurb: 'Entry-level low-cut racing boot (2026), replacing the Jet.',
    shell: 'carbon',
    mold: {
      method: 'oven',
      tempC: 85,
      tempF: 185,
      minutes: '15–20',
      caution:
        'The Eclipse is only partly heat-moldable and has no thermoplastic in the heel, so the forefoot and cuff change more than the heel. Bont’s warranty excludes damage from overheating.',
    },
    mount: { lateral: 'slider', spacing: bontMount, label: 'Sliding mount' },
    cuff: 'low',
    sizing: 'bont-mm',
    widths: 'One width only',
    wheels: ['4x110', '3x125'],
    stockInsole: 'a flat 3 mm EVA sheet',
    narrowCuff: true,
    heelReshapes: 'limited',
    look: {
      colourway: 'Rainbow Silver Black',
      upper: '#c9ced6',
      finish: 'holo',
      carbon: '#2a3037',
      weave: 'twill',
      padding: '#17191c',
      laces: '#17191c',
      trim: '#a9afb6',
    },
    sources: ['BONT-ECL', 'BONT-HM', 'BONT-SIZE'],
  },
  'bont-slipstream': {
    id: 'bont-slipstream',
    kind: 'speed',
    name: 'Bont Slipstream',
    short: 'Slipstream',
    blurb: 'Pro racing boot: stiffer and less moldable than the Eclipse, on exposed mounting blocks.',
    shell: 'carbon',
    mold: {
      method: 'heat-gun',
      caution:
        'Bont: never put the Slipstream in an oven. Spot-heat the carbon shell only and keep heat away from the mounting blocks. It is less heat-moldable than the Eclipse.',
    },
    mount: { lateral: 'frame-slots', spacing: bontMount, label: 'Exposed mounting blocks' },
    cuff: 'low',
    sizing: 'bont-mm',
    widths: 'Standard width, narrower last than the Eclipse; MyBonts and full custom available',
    wheels: ['4x110', '3x125'],
    heelReshapes: 'limited',
    look: {
      colourway: 'White',
      upper: '#eceeef',
      finish: 'matte',
      carbon: '#4b525a',
      weave: 'silver',
      padding: '#191b1e',
      laces: '#f1f2f3',
      trim: '#26292d',
      laceCover: true,
    },
    sources: ['BONT-HM', 'BONT-SLIP', 'BONT-SIZE'],
  },
  'bont-vaypor-7': {
    id: 'bont-vaypor-7',
    kind: 'speed',
    name: 'Bont Vaypor VII',
    short: 'Vaypor VII',
    blurb: 'Premium pro racing boot on mounting blocks.',
    shell: 'carbon',
    mold: {
      method: 'heat-gun',
      caution:
        'Bont: never put the Vaypor VII in an oven. Spot-heat the carbon shell only; Bont warns improper heating can loosen the mounting blocks.',
    },
    mount: { lateral: 'frame-slots', spacing: () => 195, label: 'Aluminium mounting blocks' },
    cuff: 'low',
    sizing: 'bont-mm',
    widths: 'Narrower last; stock, MyBonts and full custom',
    wheels: ['4x110', '3x125'],
    heelReshapes: 'normal',
    look: {
      colourway: 'Black/Green',
      upper: '#17191c',
      finish: 'gloss',
      carbon: '#2a2e33',
      weave: 'forged',
      padding: '#121416',
      laces: '#121416',
      trim: '#35d07a',
    },
    sources: ['BONT-HM', 'BONT-VAY7', 'BONT-SIZE'],
  },
  urban: {
    id: 'urban',
    kind: 'urban',
    name: 'Urban skates',
    short: 'urban skates',
    blurb: 'Hard plastic shell with a removable liner, a hinged cuff and a buckle, on 80 mm wheels.',
    shell: 'plastic',
    mold: {
      method: 'liner',
      caution:
        'Heat only a liner its maker calls heat-moldable, and never heat a plastic shell in an oven unless the maker says the shell is moldable. Integrated liners (Seba High Light) can’t be molded.',
    },
    mount: { lateral: false, spacing: () => 167, label: 'UFS (167 mm, fixed)' },
    cuff: 'high',
    sizing: 'eu',
    widths: 'Varies by brand',
    wheels: ['4x80'],
    heelReshapes: 'limited',
    look: {
      colourway: 'Generic',
      upper: '#e9ecf0',
      finish: 'matte',
      carbon: '#2a333c',
      weave: 'none',
      padding: '#15181c',
      laces: '#e9ecf0',
      trim: '#15181c',
    },
    sources: ['IW-URBAN', 'EB-MOUNTS', 'IW-MYFIT', 'INTUITION'],
  },
}

export const SPEED_BOOTS: BootId[] = ['bont-semi-race-3', 'bont-eclipse', 'bont-slipstream', 'bont-vaypor-7']
export const DEFAULT_BOOT: BootId = 'bont-eclipse'

const URBAN_MOUNTS: Record<UrbanMount, BootProfile['mount']> = {
  ufs: { lateral: false, spacing: () => 167, label: 'UFS (167 mm, fixed)' },
  'two-point': { lateral: 'frame-slots', spacing: () => 165, label: '165 mm two-point (some allow about ±5 mm sideways)' },
  trinity: { lateral: 'frame-slots', spacing: () => 165, label: 'Powerslide Trinity (X-Slot shifts sideways)' },
}

export function bootOf(skater: SkaterAnswers): BootProfile {
  if (skater.kind === 'urban') {
    // Until the mount is known, assume the common fixed UFS mount.
    return { ...BOOTS.urban, mount: URBAN_MOUNTS[skater.urbanMount ?? 'ufs'] }
  }
  return BOOTS[skater.boot && skater.boot !== 'urban' ? skater.boot : DEFAULT_BOOT]
}

/** The wheel setup in use, limited to what the chosen skates take. */
export function wheelsOf(skater: SkaterAnswers): WheelSetup {
  const boot = bootOf(skater)
  return skater.wheels && boot.wheels.includes(skater.wheels) ? skater.wheels : boot.wheels[0]
}

/** EU shoe size → foot length in mm (Paris point: EU = 1.5 × (cm + 1.5)). */
export function euToFootMm(eu: number): number {
  return Math.round((eu / 1.5 - 1.5) * 10)
}

export const EU_SIZES = Array.from({ length: 27 }, (_, i) => 35 + i * 0.5)

/**
 * Brings older saved sessions up to date: earlier versions only knew the Eclipse
 * and allowed other wheel sizes.
 */
export function normalizeSkater(s: SkaterAnswers): SkaterAnswers {
  const kind = s.kind ?? 'speed'
  const out: SkaterAnswers = { ...s, kind }
  if (kind === 'speed' && (!s.boot || s.boot === 'urban')) out.boot = DEFAULT_BOOT
  if (kind === 'urban') out.boot = 'urban'
  const boot = bootOf(out)
  if (out.wheels && !boot.wheels.includes(out.wheels)) out.wheels = boot.wheels[0]
  return out
}
