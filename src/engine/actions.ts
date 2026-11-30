import { ECLIPSE } from '../domain/bont'
import { ZONE_BY_ID } from '../domain/zones'
import type { ZoneId } from '../domain/types'
import type { Action } from './types'

/**
 * Reusable fixes. Actions with the same id are merged in the plan, so a fix
 * suggested by several findings appears once, credited to the strongest.
 */

const HM = ECLIPSE.heatMold

export function heatMold(extra?: { padsOn?: string; purpose?: string }): Action {
  const steps = [
    'Take off the frame, the insoles and any special laces.',
    `Check the oven with a separate thermometer (built-in thermostats drift), then heat it to ${HM.tempC} °C / ${HM.tempF} °F.`,
    `Bake the boots for ${HM.minutes} minutes. They are ready when the back of the boot gives a little when squeezed.`,
    'Let them cool for a minute and test the inside with your hand. Put the insoles back.',
  ]
  if (extra?.padsOn) steps.push(extra.padsOn)
  steps.push(
    'Put the boots on in the socks you skate in. Lace and buckle firmly, then stand with your knees slightly bent. Do not walk or lift your heels while the boots are hot.',
    `Hold that position for ${HM.coolOnFeetMin} minutes while the shell cools, then leave the boots ${HM.cureHours} hours before skating.`,
  )
  return {
    id: extra?.padsOn ? `heat-mold:${extra.purpose}` : 'heat-mold',
    stage: 2,
    title: extra?.purpose ? `Heat-mold the boots ${extra.purpose}` : 'Heat-mold the boots',
    steps,
    reversible: 'yes',
    effort: 'an hour',
    effect: { heatMold: true },
    caution:
      'The Eclipse is only partly heat-moldable and has no thermoplastic in the heel, so the forefoot and cuff change more than the heel. Bont’s warranty excludes damage from overheating. Bont’s no-oven warning covers the Vaypor VII and Slipstream, not the Eclipse.',
  }
}

export function stretchSpot(zone: ZoneId, direction = 'outward'): Action {
  const z = ZONE_BY_ID[zone]
  return {
    id: `stretch:${zone}`,
    stage: 4,
    title: `Stretch the shell ${direction} at the ${z.name.toLowerCase()}`,
    steps: [
      `Find the exact spot: dab lipstick or chalk on the ${z.anatomy.split(' (')[0].toLowerCase()}, put the boot on and take it off. The mark shows on the inside of the shell.`,
      'Heat only that spot. Hold a heat gun at least 20 cm away and keep it moving, or use a hair dryer for about 5 minutes, until the shell gives under firm thumb pressure.',
      `Press it ${direction} from the inside with the rounded end of a blunt tool (Bont suggests a screwdriver handle), Bont Rip Jaws or a ball-and-ring stretcher. Hold until it has cooled.`,
      'Alternative (inside-out method): tape a 3 mm pad shaped like the bump onto your skin, pull your sock over it, warm the spot, put the boot on, lace firmly and let it cool on your foot.',
      'Skate a full session before judging, and let any bruise settle first. A boot can feel fine standing and still hurt when skating.',
    ],
    reversible: 'mostly',
    effort: 'an hour',
    effect: { stretched: zone },
    caution:
      'Go in small steps. Nobody publishes a stretch limit for carbon boots, and over-stretching lets the foot move. Never heat the sole or mounting area. Bont’s warranty excludes damage from overheating.',
  }
}

export function donut(zone: ZoneId): Action {
  const z = ZONE_BY_ID[zone]
  return {
    id: `donut:${zone}`,
    stage: 1,
    title: `Put a donut pad around the ${z.name.toLowerCase()}`,
    steps: [
      `Cut a ring of 3–5 mm firm foam with a hole slightly larger than the bump. It goes around the ${z.anatomy.split(' (')[0].toLowerCase()}, never on top of it.`,
      'Tape it to your skin or sock so it can’t move, then lace up as usual.',
      'If it helps, the spot is a real shell conflict. Keep the pad, or stretch the shell there later and remove it.',
    ],
    reversible: 'yes',
    effort: 'minutes',
  }
}

export const heelLockLacing: Action = {
  id: 'heel-lock-lacing',
  stage: 1,
  title: 'Lock the heel with a heel-lock loop and the buckle',
  steps: [
    'At the top two eyelets, run each lace up the same side to make a small loop, then cross each lace through the opposite loop (runner’s loop).',
    'Pull the loops snug, tight enough that you can still slide a finger under the knot.',
    'Close the buckle firmly enough to stop heel lift, but not so tight it cuts circulation.',
  ],
  reversible: 'yes',
  effort: 'minutes',
  effect: { skater: { lacing: 'heel-lock' } },
}

export const zoneLacing: Action = {
  id: 'zone-lacing',
  stage: 1,
  title: 'Lace loose over the toes, firm at the instep and ankle',
  steps: [
    'Loosen the bottom three or four eyelets until the forefoot can spread when you stand.',
    'Keep the laces firm from the instep up, and use the top eyelets and buckle to hold the heel.',
    'If your toes or forefoot go numb, stop and loosen. Numbness that clears when you unlace was caused by the lacing.',
  ],
  reversible: 'yes',
  effort: 'minutes',
  effect: { skater: { tension: 'tight-ankle' } },
}

export const windowLacing: Action = {
  id: 'window-lacing',
  stage: 1,
  title: 'Skip one crossing over the sore spot (window lacing)',
  steps: [
    'Unlace down to just below the sore spot on the top of the foot.',
    'Run each lace straight up the same side for one eyelet instead of crossing, so no lace sits over the spot.',
    'Cross again above it and finish as normal. Centre the tongue so its padding sits over the tendon.',
  ],
  reversible: 'yes',
  effort: 'minutes',
  effect: { skater: { lacing: 'skip-instep' } },
}

export const fillVolume: Action = {
  id: 'fill-volume',
  stage: 1,
  title: 'Take up spare volume with thin neoprene booties',
  steps: [
    'Bont points skaters to Ezeefit booties for fit problems. The 3 mm ankle bootie takes up volume around the heel and ankle.',
    'Stay with thin socks. Thick socks compress and slide, so they add movement instead of removing it.',
    'Re-check heel lift in skating position after adding them.',
  ],
  reversible: 'yes',
  effort: 'minutes',
}

export const archSupport: Action = {
  id: 'arch-support',
  stage: 1,
  title: 'Support the arch before you touch the frame',
  steps: [
    'Replace the stock insole (a flat 3 mm EVA sheet on the Eclipse) with a supportive or heat-moldable footbed, or a custom one.',
    'Check that it fits the shell without lifting your heel or crowding the toes.',
    'Skate two sessions and re-test the relaxed-ankle stand. If the skate still tips in, then look at the frame.',
  ],
  reversible: 'yes',
  effort: 'minutes',
  effect: { skater: { insole: 'support' } },
  caution: 'A thicker footbed raises the foot in the shell, which can move ankle-bone or toe-box pressure. Re-check those spots.',
}

export const metPad: Action = {
  id: 'met-pad',
  stage: 1,
  title: 'Add a metatarsal pad just behind the ball of the foot',
  steps: [
    'Stick a small dome-shaped metatarsal pad to the insole just behind the 2nd to 4th metatarsal heads. It goes behind the ball of the foot, never under it.',
    'It spreads the metatarsals and takes pressure off the nerves running between them.',
    'Wear thin socks while testing, and loosen the forefoot lacing.',
  ],
  reversible: 'yes',
  effort: 'minutes',
}

export const thinSocks: Action = {
  id: 'thin-socks',
  stage: 1,
  title: 'Switch to a thin race sock',
  steps: [
    'Thick socks take up forefoot room and bunch under the laces. Use a thin, snug synthetic race sock.',
    'Measure and mold in the same socks you skate in (Bont).',
  ],
  reversible: 'yes',
  effort: 'minutes',
  effect: { skater: { sock: 'thin' } },
}

export function checkLength(): Action {
  return {
    id: 'check-length',
    stage: 0,
    title: 'Check the boot length with the stand-tall test',
    steps: [
      'Lace up normally in your skating socks and stand tall. Your longest toe should just touch the end.',
      'Bend into skating position. The toes should pull back slightly from the end.',
      'If your toes are curled while standing tall, the shell is short. Compare your foot length with Bont’s chart: the size number is the longest foot it fits, in mm.',
    ],
    reversible: 'yes',
    effort: 'minutes',
  }
}

export function setBaseline(): Action {
  return {
    id: 'set-baseline',
    stage: 0,
    effect: { skater: { frameSet: 'baseline' }, resetFrame: true },
    title: 'Put the frame on Bont’s baseline before fine-tuning',
    steps: [
      'Bont’s rule is to centre the frame under the centre of the heel at the back and the centre of the 2nd toe at the front.',
      'Pull the tongue aside and find the centre of your 2nd toe through the boot. Mark the heel centre on the back of the shell.',
      'Stretch a thread or straight edge between the two marks, then slide the sliders until the frame centreline sits on it. Tighten front and rear alternately until very snug.',
      'Some coaches prefer the gap between the big and 2nd toe (Begg). That is about 9 mm further toward the big toe at the front mount, so pick one as your starting point and record it.',
    ],
    reversible: 'yes',
    effort: 'an hour',
  }
}

export function frameMove(direction: 'medial' | 'lateral', frontMm: number, rearMm: number): Action {
  const toward = direction === 'medial' ? 'big toe' : 'little toe'
  const sign = direction === 'medial' ? -1 : 1
  const both = rearMm > 0
  const title = both
    ? `Shift the frame toward the ${toward}: ${fmt(frontMm)} front, ${fmt(rearMm)} rear`
    : `Shift the front of the frame ${fmt(frontMm)} toward the ${toward}`
  const wedgeSide = direction === 'medial' ? 'little-toe' : 'big-toe'
  return {
    id: `frame-${direction}`,
    stage: 3,
    title,
    steps: [
      'Mark where the frame sits now: put tape across the sole at each mount and draw a line along the frame edge.',
      `Loosen the mounting bolt${both ? 's' : ''} just enough for the slider to move.`,
      `Slide the front ${fmt(frontMm)} toward the ${toward}${both ? `, and the rear ${fmt(rearMm)}` : '. Leave the rear where it is'}. Measure against your tape line with calipers or a steel rule.`,
      'Tighten front and rear alternately until very snug (Bont). Powerslide gives about 4–5 Nm.',
      'Re-test with the relaxed-ankle stand, 2 minutes of skating and a one-foot glide. Then skate two sessions before changing anything else.',
    ],
    reversible: 'yes',
    effort: 'minutes',
    frameDelta: { frontMm: sign * frontMm, rearMm: sign * rearMm },
    effect: { skater: { frameSet: 'moved' } },
    caution: `If the slider runs out of travel, re-centre it and add one 1 mm Bont wedge, thick side toward the ${wedgeSide} (Begg, Powerslide). Bont’s own wedge copy says the opposite side, so test it. Bont’s warranty excludes damage from washers between boot and frame.`,
  }
}

function fmt(mm: number) {
  return `${mm.toFixed(mm % 1 ? 1 : 0)} mm`
}
