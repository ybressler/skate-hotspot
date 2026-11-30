import type { ZoneId } from '../domain/types'
import type { ScenarioId } from './kinematics'

export interface Form {
  id: ScenarioId
  name: string
  /** What you'd see on video. */
  looks: string
  /** The coaching fix. */
  cue: string
  /** Spots this form is known to load, for the explanation text. */
  zones: ZoneId[]
  /** Diagnosis findings this form feeds. */
  findings: string[]
  sources: string[]
}

export const FORMS: Form[] = [
  {
    id: 'good',
    name: 'Good form',
    looks: 'Knee near 100°, hips behind the heels, skate set down under the hip on its outside edge, rolled to the inside edge through a sideways push.',
    cue: 'Reference stroke. Some heel and inner-forefoot pressure in the push is normal.',
    zones: ['heel-bottom', 'met1'],
    findings: [],
    sources: ['ISBS', 'BONT-FAQ'],
  },
  {
    id: 'ankle-in',
    name: 'Ankle collapses inward',
    looks: 'The boot rolls onto its inside edge during the glide while the shin stays upright.',
    cue: 'Check the relaxed-ankle stand. Support the arch, then move the frame 1 mm toward the big toe.',
    zones: ['cuff-outer', 'med-malleolus', 'navicular', 'arch', 'met1'],
    findings: ['frame-lateral', 'arch-collapse', 'ankle-strength'],
    sources: ['NETT', 'PS-FIT', 'ILW-FRAME'],
  },
  {
    id: 'ankle-out',
    name: 'Ankle rolls outward',
    looks: 'The skate rides its outside edge through the glide and is slow to reach the inside edge.',
    cue: 'Move the frame 1 mm toward the little toe and re-test.',
    zones: ['cuff-inner', 'lat-malleolus', 'met5', 'met5-base'],
    findings: ['frame-medial', 'ankle-strength'],
    sources: ['NETT', 'PS-FIT'],
  },
  {
    id: 'toe-push',
    name: 'Pushing off the toes',
    looks: 'The push goes backward and finishes on the front wheel, so the heel lifts in the boot.',
    cue: '“Lift your toes and push to the side with your heels.” (Bont)',
    zones: ['toe-tips', 'ball', 'heel-sides', 'heel-back'],
    findings: ['toe-push', 'heel-unlocked'],
    sources: ['BONT-FAQ', 'PLETT-TOE', 'BEGG-WEAR'],
  },
  {
    id: 'sit-back',
    name: 'Sitting back',
    looks: 'Hips well behind the heels; the skate lands out in front on its rear wheel.',
    cue: 'Set the whole frame down under the hip, quietly.',
    zones: ['heel-bottom', 'achilles'],
    findings: ['hard-landing'],
    sources: ['PS-RACE', 'MILLER'],
  },
  {
    id: 'upright',
    name: 'Upright, bent at the waist',
    looks: 'Knees fairly straight with the bend coming from the waist, so the shin presses the tongue.',
    cue: 'Bend the knees, not the waist. Aim for a knee angle near 100–110°.',
    zones: ['cuff-front', 'instep'],
    findings: ['shin-posture', 'lace-bite'],
    sources: ['MILLER', 'PS-RACE'],
  },
  {
    id: 'knees-in',
    name: 'Knees fall inside the toes',
    looks: 'Seen from the front, the knee tracks inside the line of the skate.',
    cue: 'Keep the knee over the 2nd toe. Arch support often helps.',
    zones: ['arch', 'navicular', 'met1', 'cuff-inner'],
    findings: ['arch-collapse'],
    sources: ['PS-FIT'],
  },
  {
    id: 'corner',
    name: 'Corner (crossovers)',
    looks: 'Leaning into a left turn: the left skate rides its outside edge, the right skate its inside edge.',
    cue: 'Keep the ankle stacked over the skate instead of folding into the wall.',
    zones: ['met5', 'met5-base', 'lat-malleolus', 'met1', 'navicular', 'med-malleolus'],
    findings: ['corner-wall'],
    sources: ['MECH'],
  },
]

export const FORM_BY_ID = Object.fromEntries(FORMS.map((f) => [f.id, f])) as Record<ScenarioId, Form>
