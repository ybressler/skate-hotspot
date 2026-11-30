import type { QuestionId } from '../engine/types'
import { SIZE_OPTIONS } from './bont'

export interface Option<V extends string | number = string> {
  value: V
  label: string
  hint?: string
}

export interface ChoiceQuestion {
  kind: 'choice'
  id: QuestionId
  label: string
  help?: string
  options: Option[]
}

export interface NumberQuestion {
  kind: 'number'
  id: QuestionId
  label: string
  help?: string
  unit: string
  min: number
  max: number
  step: number
  placeholder?: string
}

export interface MultiQuestion {
  kind: 'multi'
  id: QuestionId
  label: string
  help?: string
  options: Option[]
}

export interface SelectQuestion {
  kind: 'select'
  id: QuestionId
  label: string
  help?: string
  options: Option<number>[]
}

export type Question = ChoiceQuestion | NumberQuestion | MultiQuestion | SelectQuestion

export const QUESTIONS: Question[] = [
  /* ---------------- skater & skate ---------------- */
  {
    kind: 'choice',
    id: 'skater.level',
    label: 'Experience',
    options: [
      { value: 'new', label: 'Under a year' },
      { value: 'club', label: 'Club skater' },
      { value: 'racing', label: 'Racing' },
    ],
  },
  {
    kind: 'select',
    id: 'skater.bootSize',
    label: 'Boot size',
    help: 'Bont’s 2026 sizing: the number is the longest foot it fits, in mm (size 265 fits 261–265 mm).',
    options: SIZE_OPTIONS.map((n) => ({ value: n, label: String(n) })),
  },
  {
    kind: 'choice',
    id: 'skater.heatMolded',
    label: 'Heat-molded?',
    options: [
      { value: 'never', label: 'Never' },
      { value: 'once', label: 'Once' },
      { value: 'multiple', label: 'Two or more times' },
    ],
  },
  {
    kind: 'choice',
    id: 'skater.sessions',
    label: 'Sessions in these boots',
    options: [
      { value: 'few', label: 'Under 5' },
      { value: 'some', label: '5 to 20' },
      { value: 'many', label: 'Over 20' },
    ],
  },
  {
    kind: 'choice',
    id: 'skater.insole',
    label: 'Insole',
    options: [
      { value: 'stock', label: 'Stock / flat' },
      { value: 'support', label: 'Off-the-shelf arch support' },
      { value: 'custom', label: 'Custom footbed' },
    ],
  },
  {
    kind: 'choice',
    id: 'skater.sock',
    label: 'Socks',
    options: [
      { value: 'none', label: 'Barefoot' },
      { value: 'thin', label: 'Thin race sock' },
      { value: 'regular', label: 'Regular sock' },
      { value: 'thick', label: 'Thick sock' },
    ],
  },
  {
    kind: 'choice',
    id: 'skater.lacing',
    label: 'Lacing pattern',
    options: [
      { value: 'standard', label: 'Criss-cross every eyelet' },
      { value: 'skip-instep', label: 'Skips eyelets over the instep' },
      { value: 'heel-lock', label: 'Heel-lock loop at the top' },
    ],
  },
  {
    kind: 'choice',
    id: 'skater.tension',
    label: 'Where laces are tightest',
    options: [
      { value: 'even', label: 'Even all the way' },
      { value: 'tight-forefoot', label: 'Tightest over the toes' },
      { value: 'tight-ankle', label: 'Tightest at the ankle' },
      { value: 'tight-all', label: 'As tight as possible everywhere' },
    ],
  },
  {
    kind: 'choice',
    id: 'skater.wheels',
    label: 'Wheels',
    options: [
      { value: '4x90', label: '4×90' },
      { value: '4x100', label: '4×100' },
      { value: '4x110', label: '4×110' },
      { value: '3x110', label: '3×110' },
      { value: '3x125', label: '3×125' },
    ],
  },
  {
    kind: 'choice',
    id: 'skater.frameSet',
    label: 'Frame position so far',
    help: 'Bont’s baseline: frame under the centre of the heel and the centre of the 2nd toe.',
    options: [
      { value: 'factory', label: 'Never adjusted' },
      { value: 'baseline', label: 'Set to the baseline' },
      { value: 'moved', label: 'Moved on purpose' },
    ],
  },
  /* ---------------- technique, from a coach or video ---------------- */
  {
    kind: 'choice',
    id: 'skater.sitsBack',
    label: 'Weight sits on the heels',
    help: 'From video or a coach: hips behind the heels, toes light.',
    options: yesNo(),
  },
  {
    kind: 'choice',
    id: 'skater.toePush',
    label: 'Pushes off the toes',
    help: 'The push ends with a flick from the front wheel or blade tip instead of the whole blade.',
    options: yesNo(),
  },
  {
    kind: 'choice',
    id: 'skater.kneesIn',
    label: 'Knees fall inside the toes',
    help: 'Seen from the front while gliding on one leg.',
    options: yesNo(),
  },
  {
    kind: 'choice',
    id: 'skater.toeGrip',
    label: 'Grips with the toes',
    help: 'Toes clench inside the boot, especially when nervous or tired.',
    options: yesNo(),
  },
  {
    kind: 'choice',
    id: 'skater.upright',
    label: 'Skates fairly upright',
    help: 'Knee angle well above 110° in the basic position.',
    options: yesNo(),
  },
  /* ---------------- per foot ---------------- */
  {
    kind: 'number',
    id: 'foot.lengthMm',
    label: 'Foot length',
    help: 'Heel against a wall, standing, mark the longest toe. Measure in the sock you skate in.',
    unit: 'mm',
    min: 180,
    max: 340,
    step: 1,
    placeholder: '268',
  },
  {
    kind: 'number',
    id: 'foot.widthMm',
    label: 'Foot width',
    help: 'Standing, across the widest point of the forefoot (big-toe joint to little-toe joint).',
    unit: 'mm',
    min: 70,
    max: 130,
    step: 1,
    placeholder: '102',
  },
  {
    kind: 'choice',
    id: 'foot.arch',
    label: 'Arch height',
    options: [
      { value: 'low', label: 'Low / flat' },
      { value: 'normal', label: 'Medium' },
      { value: 'high', label: 'High' },
    ],
  },
  {
    kind: 'choice',
    id: 'foot.instep',
    label: 'Instep height',
    help: 'How tall the top of the foot is. High insteps run out of room under the laces.',
    options: [
      { value: 'low', label: 'Low' },
      { value: 'normal', label: 'Medium' },
      { value: 'high', label: 'High' },
    ],
  },
  {
    kind: 'multi',
    id: 'foot.bumps',
    label: 'Known bumps or foot features',
    options: [
      { value: 'bunion', label: 'Bunion' },
      { value: 'tailors-bunion', label: 'Little-toe bunion' },
      { value: 'accessory-navicular', label: 'Inner midfoot bump' },
      { value: 'haglund', label: 'Heel bump' },
      { value: 'prominent-ankles', label: 'Prominent ankle bones' },
      { value: 'hammer-toes', label: 'Curled / hammer toes' },
      { value: 'wide-forefoot', label: 'Wide forefoot' },
      { value: 'narrow-heel', label: 'Narrow heel' },
    ],
  },
  {
    kind: 'choice',
    id: 'foot.ankleRoll',
    label: 'Gliding on this foot, the ankle…',
    help: 'Have someone film from behind while you glide on one skate along a straight line.',
    options: [
      { value: 'in', label: 'Collapses inward' },
      { value: 'out', label: 'Rolls outward' },
      { value: 'neutral', label: 'Stays upright' },
      { value: 'unsure', label: 'Not sure' },
    ],
  },
  {
    kind: 'choice',
    id: 'foot.balanceTip',
    label: 'Relaxed-ankle stand: the skate tips…',
    help: 'Hold a rail, stand on this skate and let the ankle go completely loose. Then skate 2 minutes and try again.',
    options: [
      { value: 'in', label: 'Onto the inside edge' },
      { value: 'out', label: 'Onto the outside edge' },
      { value: 'stable', label: 'Balances upright' },
      { value: 'unsure', label: 'Not sure' },
    ],
  },
  {
    kind: 'choice',
    id: 'foot.wear',
    label: 'Wheel wear before rotating',
    help: 'Wear shows how you push, not where the frame sits (Begg).',
    options: [
      { value: 'front-inside', label: 'Front wheel, inside edge first' },
      { value: 'rear-first', label: 'Rear wheels first' },
      { value: 'coned-inside', label: 'All wheels coned on the inside' },
      { value: 'even', label: 'Even' },
      { value: 'unsure', label: 'Not sure' },
    ],
  },
  {
    kind: 'choice',
    id: 'foot.heelLift',
    label: 'Heel lift',
    help: 'Laced and in skating position, does the heel rise when you flex forward or push?',
    options: [
      { value: 'none', label: 'None' },
      { value: 'slight', label: 'A few mm' },
      { value: 'clear', label: 'Clearly lifts' },
    ],
  },
  {
    kind: 'choice',
    id: 'foot.toeRoom',
    label: 'Standing tall, the longest toe…',
    options: [
      { value: 'curled', label: 'Is pressed or curled' },
      { value: 'touch', label: 'Just touches the end' },
      { value: 'gap', label: 'Has a gap' },
    ],
  },
  {
    kind: 'multi',
    id: 'foot.stretched',
    label: 'Spots already stretched or punched',
    options: [
      { value: 'met1', label: 'Big-toe joint' },
      { value: 'met5', label: 'Little-toe joint' },
      { value: 'met5-base', label: 'Outer midfoot bump' },
      { value: 'navicular', label: 'Inner midfoot bump' },
      { value: 'med-malleolus', label: 'Inner ankle bone' },
      { value: 'lat-malleolus', label: 'Outer ankle bone' },
      { value: 'toe-tops', label: 'Toe box height' },
      { value: 'toe-tips', label: 'Toe box length' },
      { value: 'heel-back', label: 'Back of heel' },
    ],
  },
]

function yesNo(): Option[] {
  return [
    { value: 'yes', label: 'Yes' },
    { value: 'no', label: 'No' },
    { value: 'unsure', label: 'Not sure' },
  ]
}

export const QUESTION_BY_ID = Object.fromEntries(QUESTIONS.map((q) => [q.id, q])) as Record<
  QuestionId,
  Question | undefined
>
