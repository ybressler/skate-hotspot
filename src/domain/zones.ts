import type { ZoneId } from './types'

export type ViewId = 'plan' | 'medial' | 'lateral' | 'rear'

/**
 * Where a zone sits in each view.
 * plan:    [u, v] as fractions of foot length / ball width (v + = lateral)
 * medial/lateral: [u, h] as fraction of foot length / mm above the insole
 * rear:    [v, h] fraction of ball width (+ = lateral) / mm above the insole
 */
export interface ZonePlacement {
  plan?: readonly [number, number]
  medial?: readonly [number, number]
  lateral?: readonly [number, number]
  rear?: readonly [number, number]
}

export interface Zone {
  id: ZoneId
  /** What a skater would call it */
  name: string
  /** What a fitter or podiatrist would call it */
  anatomy: string
  region: 'forefoot' | 'midfoot' | 'rearfoot' | 'ankle' | 'cuff'
  side: 'medial' | 'lateral' | 'top' | 'bottom' | 'back' | 'front' | 'both'
  at: ZonePlacement
  /** Hit radius in mm */
  r: number
  /** Can the carbon shell be stretched here? */
  stretchable: 'yes' | 'limited' | 'no'
}

export const ZONES: Zone[] = [
  {
    id: 'toe-tips',
    name: 'Toe tips',
    anatomy: 'Distal phalanges, toenails',
    region: 'forefoot',
    side: 'front',
    at: { plan: [0.975, -0.12], medial: [0.985, 14], lateral: [0.94, 12] },
    r: 16,
    stretchable: 'limited',
  },
  {
    id: 'toe-tops',
    name: 'Top of toes',
    anatomy: 'Dorsal toes, interphalangeal joints',
    region: 'forefoot',
    side: 'top',
    at: { medial: [0.9, 30], lateral: [0.86, 28] },
    r: 14,
    stretchable: 'yes',
  },
  {
    id: 'met1',
    name: 'Big-toe joint',
    anatomy: '1st metatarsal head (bunion area)',
    region: 'forefoot',
    side: 'medial',
    at: { plan: [0.73, -0.47], medial: [0.73, 18] },
    r: 15,
    stretchable: 'yes',
  },
  {
    id: 'met5',
    name: 'Little-toe joint',
    anatomy: '5th metatarsal head (tailor’s bunion area)',
    region: 'forefoot',
    side: 'lateral',
    at: { plan: [0.64, 0.47], lateral: [0.645, 16] },
    r: 15,
    stretchable: 'yes',
  },
  {
    id: 'ball',
    name: 'Ball of foot',
    anatomy: 'Plantar metatarsal heads, interdigital nerves',
    region: 'forefoot',
    side: 'bottom',
    at: { plan: [0.7, -0.05], medial: [0.71, 2], lateral: [0.7, 2] },
    r: 18,
    stretchable: 'no',
  },
  {
    id: 'met5-base',
    name: 'Outer midfoot bump',
    anatomy: 'Base of 5th metatarsal (styloid process)',
    region: 'midfoot',
    side: 'lateral',
    at: { plan: [0.45, 0.42], lateral: [0.45, 16] },
    r: 13,
    stretchable: 'yes',
  },
  {
    id: 'navicular',
    name: 'Inner midfoot bump',
    anatomy: 'Navicular tuberosity',
    region: 'midfoot',
    side: 'medial',
    at: { plan: [0.37, -0.37], medial: [0.37, 34] },
    r: 13,
    stretchable: 'yes',
  },
  {
    id: 'arch',
    name: 'Arch',
    anatomy: 'Medial longitudinal arch, plantar fascia',
    region: 'midfoot',
    side: 'bottom',
    at: { plan: [0.42, -0.14], medial: [0.5, 6] },
    r: 18,
    stretchable: 'no',
  },
  {
    id: 'instep',
    name: 'Top of foot',
    anatomy: 'Dorsal midfoot, extensor tendons (lace bite)',
    region: 'midfoot',
    side: 'top',
    at: { plan: [0.5, 0.04], medial: [0.42, 62], lateral: [0.42, 60] },
    r: 16,
    stretchable: 'limited',
  },
  {
    id: 'med-malleolus',
    name: 'Inner ankle bone',
    anatomy: 'Medial malleolus',
    region: 'ankle',
    side: 'medial',
    at: { plan: [0.19, -0.36], medial: [0.19, 74], rear: [-0.38, 74] },
    r: 13,
    stretchable: 'yes',
  },
  {
    id: 'lat-malleolus',
    name: 'Outer ankle bone',
    anatomy: 'Lateral malleolus',
    region: 'ankle',
    side: 'lateral',
    at: { plan: [0.15, 0.37], lateral: [0.15, 62], rear: [0.38, 62] },
    r: 13,
    stretchable: 'yes',
  },
  {
    id: 'heel-back',
    name: 'Back of heel',
    anatomy: 'Posterior calcaneus (Haglund’s bump)',
    region: 'rearfoot',
    side: 'back',
    at: { plan: [0.01, 0.0], medial: [0.0, 42], lateral: [0.0, 42], rear: [0.0, 42] },
    r: 13,
    stretchable: 'limited',
  },
  {
    id: 'heel-sides',
    name: 'Heel sides',
    anatomy: 'Medial and lateral calcaneus (heel cup)',
    region: 'rearfoot',
    side: 'both',
    at: { plan: [0.08, 0.3], medial: [0.08, 26], lateral: [0.08, 26], rear: [-0.3, 24] },
    r: 12,
    stretchable: 'no',
  },
  {
    id: 'heel-bottom',
    name: 'Bottom of heel',
    anatomy: 'Plantar calcaneus, heel fat pad',
    region: 'rearfoot',
    side: 'bottom',
    at: { plan: [0.12, -0.05], medial: [0.12, 2], lateral: [0.12, 2], rear: [0.0, 3] },
    r: 14,
    stretchable: 'no',
  },
  {
    id: 'achilles',
    name: 'Achilles',
    anatomy: 'Achilles tendon above the heel counter',
    region: 'ankle',
    side: 'back',
    at: { medial: [0.02, 96], lateral: [0.02, 96], rear: [0.0, 96] },
    r: 13,
    stretchable: 'limited',
  },
  {
    id: 'cuff-front',
    name: 'Front of ankle',
    anatomy: 'Anterior ankle, tibialis anterior tendon at the top lace',
    region: 'cuff',
    side: 'front',
    at: { medial: [0.3, 96], lateral: [0.3, 94] },
    r: 13,
    stretchable: 'no',
  },
  {
    id: 'cuff-inner',
    name: 'Inner cuff edge',
    anatomy: 'Top rim of the cuff, inner side of the lower leg',
    region: 'cuff',
    side: 'medial',
    at: { medial: [0.13, 120], rear: [-0.36, 120] },
    r: 13,
    stretchable: 'limited',
  },
  {
    id: 'cuff-outer',
    name: 'Outer cuff edge',
    anatomy: 'Top rim of the cuff, outer side of the lower leg',
    region: 'cuff',
    side: 'lateral',
    at: { lateral: [0.13, 118], rear: [0.36, 118] },
    r: 13,
    stretchable: 'limited',
  },
]

export const ZONE_BY_ID: Record<ZoneId, Zone> = Object.fromEntries(
  ZONES.map((z) => [z.id, z]),
) as Record<ZoneId, Zone>
