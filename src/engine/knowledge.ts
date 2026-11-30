import { sizeRow } from '../domain/bont'
import type { Moment, PainMark, Sensation, ZoneId } from '../domain/types'
import { ZONE_BY_ID } from '../domain/zones'
import {
  archSupport,
  checkLength,
  donut,
  fillVolume,
  frameMove,
  heatMold,
  heelLockLacing,
  metPad,
  setBaseline,
  stretchSpot,
  thinSocks,
  windowLacing,
  zoneLacing,
} from './actions'
import type { Action, Ctx, Hypothesis } from './types'

/* ------------------------------------------------------------------ */
/* Helpers                                                             */
/* ------------------------------------------------------------------ */

const MEDIAL: ZoneId[] = ['met1', 'navicular', 'med-malleolus', 'cuff-inner']
const LATERAL: ZoneId[] = ['met5', 'met5-base', 'lat-malleolus', 'cuff-outer']
const SHELL: ZoneId[] = ['met1', 'met5', 'met5-base', 'navicular', 'med-malleolus', 'lat-malleolus', 'toe-tops', 'heel-back']

/** Felt standing still, or from the moment the boot is laced. */
const isStatic = (ms: PainMark[]) => ms.some((m) => m.moments.includes('standing') || m.onset === 'immediate')
/** Every mark has timing info and none of it is standing still. */
const skatingOnly = (ms: PainMark[]) =>
  ms.length > 0 && ms.every((m) => m.moments.length > 0 && !m.moments.includes('standing') && m.onset !== 'immediate')
const only = (ms: PainMark[], moment: Moment) =>
  ms.length > 0 && ms.every((m) => m.moments.length > 0 && m.moments.every((x) => x === moment))
const during = (ms: PainMark[], ...moments: Moment[]) => ms.some((m) => moments.some((x) => m.moments.includes(x)))
const feels = (ms: PainMark[], ...s: Sensation[]) => ms.some((m) => s.includes(m.sensation))
const builds = (ms: PainMark[]) => ms.some((m) => m.onset === 'minutes' || m.onset === 'late')
const bump = (c: Ctx, b: NonNullable<Ctx['answers']['bumps']>[number]) => (c.answers.bumps ?? []).includes(b)
const stretched = (c: Ctx, z: ZoneId) => (c.answers.stretched ?? []).includes(z)
const name = (z: ZoneId) => ZONE_BY_ID[z].name.toLowerCase()

/**
 * Speed skating turns counter-clockwise, so in corners the left skate rides its
 * outside edge (loading its lateral wall) and the right skate its inside edge.
 */
const loadedWall = (c: Ctx): ZoneId[] => (c.side === 'L' ? LATERAL : MEDIAL)

/** Bigger frame moves only when the static test and the glide agree. */
function frameStep(c: Ctx, score: number, dir: 'in' | 'out'): { front: number; rear: number } {
  const agree = c.answers.balanceTip === dir && c.answers.ankleRoll === dir
  return agree && score >= 7 ? { front: 1, rear: 0.5 } : { front: 1, rear: 0 }
}

function baselineFirst(c: Ctx): Action[] {
  if (!c.boot.mount.lateral) return []
  return c.skater.frameSet === 'factory' || c.skater.frameSet === undefined ? [setBaseline(c.boot)] : []
}

/* ------------------------------------------------------------------ */
/* Knowledge base                                                      */
/* ------------------------------------------------------------------ */

export const HYPOTHESES: Hypothesis[] = [
  /* ---------------------------- sizing ---------------------------- */
  {
    id: 'size-short',
    category: 'sizing',
    title: 'The boot is too short',
    why: 'If the shell is shorter than the foot, the toes jam against the toe cap with every push. Carbon gives only a few millimetres of length, so this is the one problem molding cannot really fix.',
    priority: 10,
    gate: (c) => c.has('toe-tips') || c.sizing.verdict.length === 'short',
    rules: [
      {
        ask: ['skater.bootSize', 'foot.lengthMm'],
        weight: 3,
        test: (c) => (c.sizing.lengthDeltaMm ?? 0) > 0,
        because: (c) =>
          `Your foot (${c.answers.lengthMm} mm) is ${c.sizing.lengthDeltaMm} mm longer than size ${c.skater.bootSize} is charted for.`,
      },
      {
        ask: ['skater.bootSize', 'foot.lengthMm'],
        weight: -2,
        test: (c) => (c.sizing.lengthDeltaMm ?? 0) <= -3,
        because: (c) => `Size ${c.skater.bootSize} leaves ${-(c.sizing.lengthDeltaMm ?? 0)} mm of charted length over your foot.`,
      },
      { ask: 'foot.toeRoom', weight: 3, test: (c) => c.answers.toeRoom === 'curled', because: 'Standing tall, your longest toe is pressed or curled.' },
      { ask: 'foot.toeRoom', weight: -3, test: (c) => c.answers.toeRoom === 'gap', because: 'You have a gap at the toe standing tall, so length is not the limit.' },
      { weight: 2, test: (c) => isStatic(c.at('toe-tips')), because: 'Toe-tip pain starts as soon as you stand in the boot.' },
      { weight: -1, test: (c) => only(c.at('toe-tips'), 'pushoff'), because: 'Toe-tip pain only at push-off points more to pushing off the toes than to length.' },
      { ask: 'foot.heelLift', weight: -2, test: (c) => c.answers.heelLift === 'clear', because: 'Your heel lifts, so the foot is sliding forward into the toe cap rather than the boot being short.' },
      { ask: 'foot.stretched', weight: 1, test: (c) => stretched(c, 'toe-tips'), because: 'The toe box has already been lengthened and still hurts.' },
    ],
    actions: (c) => {
      const out: Action[] = [checkLength()]
      out.push(heatMold(c.boot, { purpose: 'with a toe cap to gain a little length', padsOn: 'Tape a 3 mm pad over the tips of your toes, under the sock, so the toe cap forms slightly longer.' }))
      const row = sizeRow(c.skater.bootSize)
      const eu = c.boot.sizing === 'eu'
      if ((row || eu) && c.skater.bootSize !== undefined && (c.sizing.lengthDeltaMm ?? 0) >= 3) {
        const next = c.sizing.suggestedSize ?? (eu ? c.skater.bootSize + 0.5 : (row?.size ?? 0) + 5)
        out.push({
          id: 'resize',
          stage: 0,
          title: eu ? `Consider EU ${next}` : `Consider size ${next}`,
          steps: eu
            ? [
                `Your measured ${c.answers.lengthMm} mm foot is closer to EU ${next}. Urban skates also vary by brand, so check that brand's own chart.`,
                'Re-measure both feet first: standing, heel against a wall, in your skating socks, pen held upright.',
              ]
            : [
                `Bont sizes go up in 5 mm steps and the size number is the longest foot it fits. Your measured ${c.answers.lengthMm} mm foot falls in size ${next}.`,
                'Re-measure both feet first: standing, heel against a wall, in your skating socks, pen held upright.',
                'Do not assume an older Bont size (such as a Jet) carries over: Bont moved to a new mm-based sizing in 2026.',
              ],
          reversible: 'yes',
          effort: 'shop visit',
          caution: 'Bont does not accept returns on heat-molded or worn boots for fit.',
        })
      }
      return out
    },
    sources: ['BONT-SIZE', 'PS-RACE', 'SNOWBRAINS', 'BONT-WTY'],
  },
  {
    id: 'size-big',
    category: 'sizing',
    title: 'The boot has too much room',
    why: 'Extra length or volume lets the foot move. Movement causes heel blisters and toe bang, and skaters tend to over-tighten the laces to compensate, which brings numbness.',
    priority: 12,
    gate: (c) => c.marks.length > 0 || c.answers.heelLift === 'clear' || c.sizing.verdict.length === 'long',
    rules: [
      {
        ask: ['skater.bootSize', 'foot.lengthMm'],
        weight: 3,
        test: (c) => c.sizing.verdict.length === 'long',
        because: (c) => `Your foot is well under the range for size ${c.skater.bootSize}: the boot is at least a full size big.`,
      },
      {
        ask: ['skater.bootSize', 'foot.lengthMm'],
        weight: 1,
        test: (c) => c.sizing.verdict.length === 'roomy',
        because: (c) => `Your foot sits just under the range for size ${c.skater.bootSize}.`,
      },
      {
        ask: ['skater.bootSize', 'foot.widthMm'],
        weight: 2,
        test: (c) => c.sizing.verdict.width === 'narrow',
        because: (c) => `Your forefoot is narrower than the charted range for size ${c.skater.bootSize}, leaving spare volume.`,
      },
      { ask: 'foot.heelLift', weight: 3, test: (c) => c.answers.heelLift === 'clear', because: 'Your heel clearly lifts in skating position.' },
      { ask: 'foot.heelLift', weight: 1, test: (c) => c.answers.heelLift === 'slight', because: 'Your heel lifts a few millimetres.' },
      { ask: 'foot.toeRoom', weight: 2, test: (c) => c.answers.toeRoom === 'gap', because: 'There is a gap at the toes when standing tall. Race boots should just touch.' },
      { ask: 'foot.toeRoom', weight: -3, test: (c) => c.answers.toeRoom === 'curled', because: 'Your toes are pressed at the end, so the boot is not long.' },
      { ask: 'skater.tension', weight: 1, test: (c) => c.skater.tension === 'tight-all', because: 'Lacing everything as tight as possible is a common way of compensating for a loose boot.' },
      { weight: 1, test: (c) => feels(c.at('heel-sides', 'heel-back'), 'rubbing'), because: 'Rubbing at the heel comes from the foot moving in the shell.' },
      { ask: 'skater.sessions', weight: 1, test: (c) => c.skater.sessions === 'many', because: 'Padding packs down with use, so older boots get roomier.' },
    ],
    actions: (c) => {
      const out: Action[] = [fillVolume, heelLockLacing, heatMold(c.boot, { purpose: 'snugly to take up volume', padsOn: 'Lace and buckle firmly as soon as your feet are in. A loosely laced boot molds bigger, and Inline Warehouse notes boots can feel up to a size bigger after molding.' })]
      if (c.sizing.verdict.length === 'long' && c.sizing.suggestedSize) {
        out.unshift({
          id: 'resize',
          stage: 0,
          title: `Consider size ${c.sizing.suggestedSize}`,
          steps: [
            `Your measured ${c.answers.lengthMm} mm foot falls in size ${c.boot.sizing === 'eu' ? 'EU ' : ''}${c.sizing.suggestedSize}, below your size ${c.skater.bootSize}.`,
            'Re-measure both feet standing, heel against a wall, in your skating socks.',
          ],
          reversible: 'yes',
          effort: 'shop visit',
          caution: 'Bont does not accept returns on heat-molded or worn boots for fit.',
        })
      }
      return out
    },
    sources: ['BONT-SIZE', 'BONT-FAQ', 'PS-RACE', 'EZEE', 'IW-HM'],
  },
  {
    id: 'width-narrow',
    category: 'sizing',
    title: 'The shell is narrow across your forefoot',
    why: 'If your forefoot is wider than the shell, both the big-toe joint and the little-toe joint press on the walls, and squeezing the metatarsals together pinches the nerves between them.',
    priority: 14,
    gate: (c) => c.has('met1', 'met5', 'ball') || c.sizing.verdict.width === 'wide',
    rules: [
      { weight: 3, test: (c) => c.has('met1') && c.has('met5'), because: 'Both sides of the forefoot hurt, which points to overall width rather than one bump.' },
      {
        ask: ['skater.bootSize', 'foot.widthMm'],
        weight: 3,
        test: (c) => (c.sizing.widthDeltaMm ?? 0) > 0,
        because: (c) =>
          `Your forefoot is ${c.sizing.widthDeltaMm} mm wider than size ${c.skater.bootSize} is charted for (${sizeRow(c.skater.bootSize)?.widthMax} mm max). ${c.boot.short}: ${c.boot.widths.toLowerCase()}.`,
      },
      {
        ask: ['skater.bootSize', 'foot.widthMm'],
        weight: -2,
        test: (c) => c.sizing.verdict.width === 'in-range' || c.sizing.verdict.width === 'narrow',
        because: (c) => `Your forefoot width is within the chart for size ${c.skater.bootSize}.`,
      },
      { ask: 'foot.bumps', weight: 2, test: (c) => bump(c, 'wide-forefoot'), because: 'You described your forefoot as wide.' },
      { weight: 1, test: (c) => isStatic(c.at('met1', 'met5', 'ball')), because: 'It starts as soon as you stand, so it comes from shape rather than movement.' },
      { weight: 1, test: (c) => feels(c.at('ball', 'met1', 'met5', 'toe-tips'), 'numb', 'burning'), because: 'Numbness or burning in the forefoot fits compressed metatarsals.' },
      { ask: 'skater.heatMolded', weight: 1, test: (c) => c.skater.heatMolded === 'never', because: 'The shell has not been molded to your forefoot yet.' },
      { weight: -2, test: (c) => only(c.at('met1', 'met5'), 'corners'), because: 'Forefoot pain only in corners points to one wall being loaded, not overall width.' },
    ],
    actions: (c) => {
      const out: Action[] = [
        zoneLacing,
        heatMold(c.boot, { purpose: 'with pads on the forefoot', padsOn: 'Tape a 3 mm pad over the big-toe joint and another over the little-toe joint, under the sock, so the forefoot forms wider.' }),
        stretchSpot(c.boot, 'met5'),
        stretchSpot(c.boot, 'met1'),
      ]
      if ((c.sizing.widthDeltaMm ?? 0) >= 5) {
        out.unshift({
          id: 'width-mismatch',
          stage: 0,
          title: 'Check whether this shell can ever be wide enough',
          steps: [
            `Your forefoot is ${c.sizing.widthDeltaMm} mm beyond the widest foot Bont charts for size ${c.skater.bootSize} (${c.boot.short}: ${c.boot.widths.toLowerCase()}).`,
            'Molding plus spot-stretching typically recovers only a few millimetres per side.',
            'If the forefoot still hurts after molding with pads, a boot offered in a wide fit or a custom boot is the long-term fix.',
          ],
          reversible: 'yes',
          effort: 'shop visit',
        })
      }
      return out
    },
    sources: ['BONT-SIZE', 'BONT-FAQ', 'BONT-HM', 'PS-RACE', 'MERCK'],
  },
  {
    id: 'toebox-low',
    category: 'shell',
    title: 'The toe box is too low',
    why: 'The top of the toe cap presses on the toe knuckles, usually because the toes curl up or a footbed lifts them into the cap.',
    priority: 20,
    gate: (c) => c.has('toe-tops'),
    rules: [
      { weight: 2, test: (c) => isStatic(c.at('toe-tops')), because: 'It hurts standing still, so it is the shape of the toe cap.' },
      { ask: 'foot.bumps', weight: 2, test: (c) => bump(c, 'hammer-toes'), because: 'Curled toes ride up into the toe cap.' },
      { ask: 'skater.insole', weight: 1, test: (c) => c.skater.insole === 'support' || c.skater.insole === 'custom', because: 'A thicker footbed lifts the toes toward the cap.' },
      { weight: 1, test: (c) => feels(c.at('toe-tops'), 'rubbing'), because: 'Rubbing on top of the toes is contact with the cap.' },
      { ask: 'foot.toeRoom', weight: 1, test: (c) => c.answers.toeRoom === 'curled', because: 'Toes curled by length pressure push their knuckles up.' },
    ],
    actions: (c) => [
      {
        id: 'thin-footbed-toes',
        stage: 1,
        title: 'Lower the toes: thin the footbed under them',
        steps: [
          'Try one session without the insole to see whether the toe pressure goes. Removing it also lowers the ankle bones in the cuff, so watch for new pressure there.',
          'If that helps, sand the front of your footbed thinner, or use a thinner insole under the toes only.',
        ],
        reversible: 'yes',
        effort: 'minutes',
      },
      stretchSpot(c.boot, 'toe-tops', 'upward'),
    ],
    sources: ['PS-FIT', 'SNOWBRAINS', 'BONT-MAN'],
  },

  /* ------------------------- one spot on the shell ------------------------- */
  {
    id: 'bump-met1',
    category: 'shell',
    title: 'The shell presses on your big-toe joint',
    why: 'A prominent 1st metatarsal head (or a bunion) meets the rigid wall of the toe box. It is the most commonly stretched spot in any hard boot.',
    priority: 30,
    gate: (c) => c.has('met1'),
    rules: [
      { ask: 'foot.bumps', weight: 3, test: (c) => bump(c, 'bunion'), because: 'You have a bunion there.' },
      { weight: 2, test: (c) => isStatic(c.at('met1')), because: 'It hurts standing still.' },
      { weight: 1, test: (c) => !c.has('met5'), because: 'Only the big-toe side hurts, so it is one bump rather than overall width.' },
      { ask: 'foot.stretched', weight: -1, test: (c) => stretched(c, 'met1'), because: 'This spot has already been stretched once, so further stretching gives less.' },
      { weight: -1, test: (c) => only(c.at('met1'), 'pushoff'), because: 'Some big-toe-side pressure at push-off is normal: an effective inline push loads the heel and inner forefoot.' },
      { weight: -1, test: (c) => c.side === 'R' && only(c.at('met1'), 'corners'), because: 'Only in corners on the right skate, which loads this wall.' },
    ],
    actions: (c) => [donut('met1'), zoneLacing, stretchSpot(c.boot, 'met1')],
    sources: ['BONT-MAN', 'BONT-RJ', 'SP-FIT', 'ISBS', 'WILDSNOW'],
  },
  {
    id: 'bump-met5',
    category: 'shell',
    title: 'The shell presses on your little-toe joint',
    why: 'The 5th metatarsal head sits at the widest point of the foot. A prominent one (tailor’s bunion) meets the outer wall of the toe box.',
    priority: 31,
    gate: (c) => c.has('met5'),
    rules: [
      { ask: 'foot.bumps', weight: 3, test: (c) => bump(c, 'tailors-bunion'), because: 'You have a bump at the little-toe joint.' },
      { weight: 2, test: (c) => isStatic(c.at('met5')), because: 'It hurts standing still.' },
      { weight: 1, test: (c) => !c.has('met1'), because: 'Only the little-toe side hurts, so it is one bump rather than overall width.' },
      { ask: 'foot.stretched', weight: -1, test: (c) => stretched(c, 'met5'), because: 'This spot has already been stretched once.' },
      { weight: -1, test: (c) => c.side === 'L' && only(c.at('met5'), 'corners'), because: 'Only in corners on the left skate, which loads this wall.' },
    ],
    actions: (c) => [donut('met5'), stretchSpot(c.boot, 'met5')],
    sources: ['BONT-MAN', 'BONT-RJ', 'SP-FIT'],
  },
  {
    id: 'bump-styloid',
    category: 'shell',
    title: 'The shell presses on the outer midfoot bump',
    why: 'The base of the 5th metatarsal sticks out on the outside of the midfoot. Boot fitters treat it as a classic hot spot, and often pad around it rather than over-enlarging the shell.',
    priority: 32,
    gate: (c) => c.has('met5-base'),
    rules: [
      { weight: 2, test: (c) => isStatic(c.at('met5-base')), because: 'It hurts standing still.' },
      { weight: 1, test: (c) => feels(c.at('met5-base'), 'pressure', 'sharp'), because: 'A sharp or pressing point on a bone is shell contact.' },
      { ask: 'foot.stretched', weight: -1, test: (c) => stretched(c, 'met5-base'), because: 'This spot has already been stretched once.' },
      { weight: -1, test: (c) => skatingOnly(c.at('met5-base')) && c.answers.ankleRoll === 'out', because: 'It only hurts skating and the ankle rolls out, which suggests load rather than shape.' },
    ],
    actions: (c) => [donut('met5-base'), stretchSpot(c.boot, 'met5-base')],
    sources: ['WILDSNOW', 'BONT-MAN', 'RLE'],
  },
  {
    id: 'bump-navicular',
    category: 'shell',
    title: 'The inner midfoot bump hits the shell',
    why: 'A prominent or accessory navicular sticks out above the arch, right where the shell curves in to hold the foot.',
    priority: 33,
    gate: (c) => c.has('navicular'),
    rules: [
      { ask: 'foot.bumps', weight: 3, test: (c) => bump(c, 'accessory-navicular'), because: 'You have a bump on the inner midfoot.' },
      { weight: 2, test: (c) => isStatic(c.at('navicular')), because: 'It hurts standing still.' },
      { ask: 'foot.stretched', weight: -1, test: (c) => stretched(c, 'navicular'), because: 'This spot has already been stretched once.' },
      { ask: 'foot.arch', weight: -1, test: (c) => c.answers.arch === 'low', because: 'A low arch drops the navicular into the wall, so support may fix it without stretching.' },
    ],
    actions: (c) => [stretchSpot(c.boot, 'navicular'), donut('navicular')],
    sources: ['PS-FIT', 'GS-AN', 'AKH-AN'],
  },
  {
    id: 'arch-collapse',
    category: 'footbed',
    title: 'Your arch collapses inside the boot',
    why: 'If the arch flattens under load, the foot rolls in inside the shell. The navicular and inner ankle bone are pushed into the wall and the knee falls inward. From outside it looks like a frame problem, but fitters fix the arch first.',
    priority: 25,
    gate: (c) =>
      c.has('navicular', 'med-malleolus', 'arch', 'met1') || c.answers.ankleRoll === 'in' || c.answers.balanceTip === 'in',
    rules: [
      { ask: 'foot.arch', weight: 3, test: (c) => c.answers.arch === 'low', because: 'You have low or flat arches.' },
      { ask: 'foot.arch', weight: -2, test: (c) => c.answers.arch === 'high', because: 'You have high arches, which rarely collapse.' },
      {
        ask: 'skater.insole',
        weight: 2,
        test: (c) => c.skater.insole === 'stock',
        because: (c) => `You skate on the stock insole${c.boot.stockInsole ? `, ${c.boot.stockInsole}` : ''}, with little arch support.`,
      },
      { ask: 'skater.insole', weight: -2, test: (c) => c.skater.insole === 'support' || c.skater.insole === 'custom', because: 'You already use an arch-supporting footbed.' },
      { weight: 1, test: (c) => c.has('navicular', 'med-malleolus'), because: 'Pain on the inner midfoot or inner ankle bone fits a foot rolling in inside the shell.' },
      { ask: 'foot.ankleRoll', weight: 1, test: (c) => c.answers.ankleRoll === 'in', because: 'Your ankle collapses inward when gliding.' },
      { ask: 'skater.kneesIn', weight: 1, test: (c) => c.skater.kneesIn === 'yes', because: 'Your knees fall inside your toes, which goes with a collapsing arch.' },
      { weight: 1, test: (c) => feels(c.at('arch'), 'cramp', 'burning'), because: 'Arch cramp or burning can come from an unsupported arch working too hard.' },
    ],
    actions: () => [archSupport],
    sources: ['PS-FIT', 'BEGG-PRON'],
  },
  {
    id: 'malleolus-med',
    category: 'shell',
    title: 'Your inner ankle bone meets the shell',
    why: 'The ankle bones must sit inside the cuff’s ankle pockets. If the bone is higher or lower than the pocket, or sticks out, it presses on the cuff.',
    priority: 34,
    gate: (c) => c.has('med-malleolus'),
    rules: [
      { weight: 1, test: (c) => !!c.boot.narrowCuff, because: (c) => `Bont describes the ${c.boot.short} cuff as narrow and sculpted for a close ankle wrap.` },
      { ask: 'foot.bumps', weight: 2, test: (c) => bump(c, 'prominent-ankles'), because: 'You have prominent ankle bones.' },
      { weight: 2, test: (c) => isStatic(c.at('med-malleolus')), because: 'It hurts standing still.' },
      { weight: 2, test: (c) => c.at('med-malleolus').some((m) => m.where === 'below' || m.where === 'above'), because: (c) => `It hurts ${c.at('med-malleolus').find((m) => m.where && m.where !== 'on')?.where} the bone, so the bone sits off the pocket height.` },
      { ask: 'foot.stretched', weight: -1, test: (c) => stretched(c, 'med-malleolus'), because: 'The pocket has already been stretched once.' },
    ],
    actions: (c) => [ankleHeight(c, 'med-malleolus'), donut('med-malleolus'), stretchSpot(c.boot, 'med-malleolus')],
    sources: ['PS-FIT', 'BEGG-ANKLE', 'RLE', 'EZEE', 'BONT-ECL'],
  },
  {
    id: 'malleolus-lat',
    category: 'shell',
    title: 'Your outer ankle bone meets the shell',
    why: 'Same mechanism as the inner ankle bone: the outer bone sits lower and further back, and a narrow cuff can catch it, especially if the skate also tips inward.',
    priority: 35,
    gate: (c) => c.has('lat-malleolus'),
    rules: [
      { weight: 1, test: (c) => !!c.boot.narrowCuff, because: (c) => `Bont describes the ${c.boot.short} cuff as narrow and sculpted for a close ankle wrap.` },
      { ask: 'foot.bumps', weight: 2, test: (c) => bump(c, 'prominent-ankles'), because: 'You have prominent ankle bones.' },
      { weight: 2, test: (c) => isStatic(c.at('lat-malleolus')), because: 'It hurts standing still.' },
      { weight: 2, test: (c) => c.at('lat-malleolus').some((m) => m.where === 'below' || m.where === 'above'), because: (c) => `It hurts ${c.at('lat-malleolus').find((m) => m.where && m.where !== 'on')?.where} the bone, so the bone sits off the pocket height.` },
      { ask: 'foot.stretched', weight: -1, test: (c) => stretched(c, 'lat-malleolus'), because: 'The pocket has already been stretched once.' },
      { weight: -1, test: (c) => skatingOnly(c.at('lat-malleolus')) && c.answers.balanceTip === 'in', because: 'It only hurts skating and the skate tips in, which points to alignment.' },
    ],
    actions: (c) => [ankleHeight(c, 'lat-malleolus'), donut('lat-malleolus'), stretchSpot(c.boot, 'lat-malleolus')],
    sources: ['PS-FIT', 'BEGG-ANKLE', 'RLE', 'BONT-ECL'],
  },
  {
    id: 'heel-bump',
    category: 'shell',
    title: 'The heel counter rubs the back of your heel',
    why: 'A bony bump on the back of the heel (Haglund’s) rubs the top of the stiff heel counter each time the ankle flexes, and any heel lift adds friction.',
    priority: 36,
    gate: (c) => c.has('heel-back', 'achilles'),
    rules: [
      { ask: 'foot.bumps', weight: 3, test: (c) => bump(c, 'haglund'), because: 'You have a bump on the back of the heel.' },
      { weight: 2, test: (c) => feels(c.at('heel-back', 'achilles'), 'rubbing'), because: 'It rubs rather than presses.' },
      { ask: 'foot.heelLift', weight: 1, test: (c) => c.answers.heelLift === 'slight' || c.answers.heelLift === 'clear', because: 'Your heel lifts, which adds friction.' },
      { weight: 1, test: (c) => isStatic(c.at('heel-back', 'achilles')), because: 'You feel it standing still.' },
    ],
    actions: (c) => [
      {
        id: 'heel-pad',
        stage: 1,
        title: 'Protect the back of the heel',
        steps: [
          'Put a gel heel pad or a felt donut around the bump, then tape over the skin to cut friction.',
          'Stop any heel lift first (see heel-lock lacing). A still heel stops rubbing.',
        ],
        reversible: 'yes',
        effort: 'minutes',
      },
      c.boot.heelReshapes === 'limited' && c.boot.shell === 'carbon'
        ? {
            ...stretchSpot(c.boot, 'heel-back'),
            caution: `Bont designed Rip Jaws for heel hot spots, but the ${c.boot.short} heel reshapes less than the rest of the shell, so expect a small change. Heat gently: Bont’s warranty excludes overheating damage.`,
          }
        : stretchSpot(c.boot, 'heel-back'),
    ],
    sources: ['BONT-RJ', 'HAGLUND', 'BONT-ECL'],
  },
  {
    id: 'heel-cup-tight',
    category: 'shell',
    title: 'The heel cup squeezes your heel',
    why: 'A heel cup narrower than your heel presses on both sides of the heel bone. A pinched heel cup can also press the nerve that runs to the sole, numbing the bottom of the foot.',
    priority: 37,
    gate: (c) => c.at('heel-sides').some((m) => m.sensation !== 'rubbing') || (c.has('heel-sides') && feels(c.at('arch', 'heel-bottom'), 'numb', 'burning')),
    rules: [
      { weight: 2, test: (c) => feels(c.at('heel-sides'), 'pressure', 'sharp'), because: 'Pressure on the sides of the heel rather than rubbing.' },
      { weight: 2, test: (c) => isStatic(c.at('heel-sides')), because: 'It hurts standing still.' },
      { weight: 1, test: (c) => feels(c.at('arch', 'heel-bottom'), 'numb', 'burning'), because: 'Numbness under the arch or heel can come from a pinched heel cup.' },
      { ask: 'foot.heelLift', weight: -1, test: (c) => c.answers.heelLift === 'clear', because: 'Your heel lifts, so the heel cup is not gripping too hard.' },
    ],
    actions: (c) => [
      thinSocks,
      c.boot.heelReshapes === 'limited' && c.boot.shell === 'carbon'
        ? {
            ...stretchSpot(c.boot, 'heel-sides'),
            caution: `The ${c.boot.short} heel reshapes less than the rest of the shell, so expect a small change. Use gentle heat and Rip Jaws on one side at a time; Bont’s warranty excludes overheating damage.`,
          }
        : stretchSpot(c.boot, 'heel-sides'),
    ],
    sources: ['BONT-ECL', 'BONT-RJ', 'WILDSNOW'],
  },
  {
    id: 'arch-overpressure',
    category: 'footbed',
    title: 'Your footbed’s arch presses too hard',
    why: 'An arch support that is too tall or too firm for your foot digs into the arch and plantar fascia, and can cramp the small foot muscles.',
    priority: 26,
    gate: (c) => c.has('arch'),
    rules: [
      { ask: 'skater.insole', weight: 2, test: (c) => c.skater.insole === 'support' || c.skater.insole === 'custom', because: 'You use a footbed with arch support.' },
      { ask: 'skater.insole', weight: -2, test: (c) => c.skater.insole === 'stock', because: 'The stock insole is flat, so it cannot press into the arch.' },
      { weight: 1, test: (c) => feels(c.at('arch'), 'pressure', 'burning', 'cramp'), because: 'Pressure, burning or cramp under the arch.' },
      { weight: 1, test: (c) => isStatic(c.at('arch')), because: 'You feel it standing still.' },
      { ask: 'foot.arch', weight: 1, test: (c) => c.answers.arch === 'low', because: 'A low arch has little room for a tall support.' },
    ],
    actions: () => [
      {
        id: 'soften-arch',
        stage: 1,
        title: 'Lower or soften the arch support',
        steps: [
          'Skate one session on the stock insole to test whether the arch support causes it.',
          'If it does, use a lower-profile or softer footbed, or have a custom one adjusted.',
          'Loosen the laces over the midfoot at the same time. Tight midfoot lacing pushes the arch onto the support.',
        ],
        reversible: 'yes',
        effort: 'minutes',
      },
    ],
    sources: ['MILLER', 'PS-FIT'],
  },
  {
    id: 'not-molded',
    category: 'shell',
    title: 'The shell has not been molded to your feet yet',
    why: 'A new carbon boot is a generic shape. Molding lets the shell relax around your foot so several pressure points can fade at once.',
    priority: 22,
    gate: (c) => c.marks.some((m) => SHELL.includes(m.zone)),
    rules: [
      { ask: 'skater.heatMolded', weight: 3, test: (c) => c.skater.heatMolded === 'never', because: 'The boots have never been heat-molded.' },
      { ask: 'skater.heatMolded', weight: -2, test: (c) => c.skater.heatMolded === 'multiple', because: 'The boots have been molded more than once already.' },
      { ask: 'skater.sessions', weight: 1, test: (c) => c.skater.sessions === 'few', because: 'The boots are new (under 5 sessions).' },
      { weight: 2, test: (c) => new Set(c.marks.filter((m) => SHELL.includes(m.zone) && isStatic([m])).map((m) => m.zone)).size >= 2, because: 'Several spots hurt standing still, which usually means the whole shell has not conformed.' },
    ],
    actions: (c) => [heatMold(c.boot)],
    sources: ['BONT-HM', 'BONT-MAN', 'IW-HM'],
  },


  /* ------------------------- urban skates ------------------------- */
  {
    id: 'liner-packed',
    category: 'shell',
    title: 'The liner has packed out',
    why: 'Urban liners compress quickly, often within the first 3–5 sessions. The foot then moves inside the hard shell, the heel lifts and the toes slide forward.',
    priority: 13,
    gate: (c) => c.boot.kind === 'urban' && (c.marks.length > 0 || c.answers.heelLift === 'slight' || c.answers.heelLift === 'clear'),
    rules: [
      { ask: 'foot.heelLift', weight: 3, test: (c) => c.answers.heelLift === 'clear', because: 'Your heel clearly lifts.' },
      { ask: 'foot.heelLift', weight: 2, test: (c) => c.answers.heelLift === 'slight', because: 'Your heel lifts a little.' },
      { ask: 'skater.sessions', weight: 2, test: (c) => c.skater.sessions === 'many' || c.skater.sessions === 'some', because: 'Liners pack out after a handful of sessions.' },
      { weight: 1, test: (c) => feels(c.at('heel-sides', 'heel-back', 'toe-tips'), 'rubbing', 'pressure'), because: 'Rubbing at the heel or toes fits a foot moving in the shell.' },
      { ask: 'skater.tension', weight: 1, test: (c) => c.skater.tension === 'tight-all', because: 'Cranking everything tight is a common way of compensating for a loose liner.' },
      { ask: 'foot.heelLift', weight: -2, test: (c) => c.answers.heelLift === 'none', because: 'Your heel stays down.' },
    ],
    actions: (c) => [
      heelLockLacing,
      {
        id: 'liner-refresh',
        stage: 1,
        title: 'Take up the packed-out space, or replace the liner',
        steps: [
          'Add thin neoprene booties (Ezeefit 2–3 mm) to fill the volume the liner has lost.',
          'If the liner is heat-moldable, remold it (see the molding step).',
          'Otherwise fit an aftermarket liner with a deeper heel pocket, such as Powerslide MyFit or Rollerblade Skate Liner Plus.',
        ],
        reversible: 'yes',
        effort: 'minutes',
      },
      heatMold(c.boot),
    ],
    sources: ['EB-NEXT', 'EZEE', 'IW-MYFIT'],
  },
  {
    id: 'cuff-strap-pressure',
    category: 'lacing',
    title: 'The cuff buckle or strap presses on your leg',
    why: 'Urban skates hold the ankle with a high cuff, a buckle and a 45° strap. Over-tightened, they press on the shin and the front of the ankle, and a strap set low digs into the top of the foot.',
    priority: 39,
    gate: (c) => c.boot.kind === 'urban' && c.has('cuff-front', 'instep', 'cuff-inner', 'cuff-outer'),
    rules: [
      { ask: 'skater.tension', weight: 2, test: (c) => c.skater.tension === 'tight-all' || c.skater.tension === 'tight-ankle', because: 'Your laces and straps are tightest at the ankle, or everywhere.' },
      { weight: 2, test: (c) => isStatic(c.at('cuff-front', 'instep')), because: 'You feel it as soon as everything is closed.' },
      { weight: 1, test: (c) => during(c.at('cuff-front', 'instep'), 'straights', 'pushoff'), because: 'It peaks when the ankle flexes forward against the cuff.' },
    ],
    actions: () => [
      {
        id: 'ease-straps',
        stage: 1,
        title: 'Ease the strap and buckle one notch',
        steps: [
          'Close the 45° strap just tight enough to hold the heel down, not to restrict the shin.',
          'Loosen the cuff buckle one notch and skate a few minutes. Tighten again only if the ankle feels unsupported.',
          'For pressure on the top of the foot, skip the lowest lace crossings under the strap.',
        ],
        reversible: 'yes',
        effort: 'minutes',
      },
    ],
    sources: ['IW-URBAN', 'EB-NEXT'],
  },

  /* ---------------------------- lacing ---------------------------- */
  {
    id: 'lace-bite',
    category: 'lacing',
    title: 'Laces and tongue press on the top of your foot',
    why: 'Lace bite: the tongue and laces press on the tendons at the front of the ankle, worst when the ankle flexes forward. A deep nerve runs under them too.',
    priority: 40,
    gate: (c) => c.has('instep', 'cuff-front'),
    rules: [
      { ask: 'skater.tension', weight: 2, test: (c) => c.skater.tension === 'tight-all' || c.skater.tension === 'tight-ankle', because: 'Your laces are tightest across the instep and ankle.' },
      { ask: 'foot.instep', weight: 2, test: (c) => c.answers.instep === 'high', because: 'You have a high instep, which runs out of room under the laces.' },
      { ask: 'skater.lacing', weight: 1, test: (c) => c.skater.lacing === 'standard', because: 'Every eyelet is crossed, so a lace sits right over the sore spot.' },
      { ask: 'skater.lacing', weight: -2, test: (c) => c.skater.lacing === 'skip-instep', because: 'You already skip the eyelets over the instep.' },
      { weight: 1, test: (c) => during(c.at('instep', 'cuff-front'), 'straights', 'pushoff'), because: 'It peaks while skating, when the ankle flexes forward.' },
      { weight: 1, test: (c) => feels(c.at('instep'), 'numb', 'burning'), because: 'Numbness on the top of the foot suggests the nerve under the laces is squeezed.' },
    ],
    actions: () => [
      windowLacing,
      {
        id: 'tongue-pad',
        stage: 1,
        title: 'Pad and centre the tongue',
        steps: [
          'Centre the tongue so its padding sits over the tendon, not beside it.',
          'Add a strip of felt or foam on each side of the sore tendon so the pressure goes around it.',
          'Lace the top eyelets a little looser so the ankle can flex forward.',
        ],
        reversible: 'yes',
        effort: 'minutes',
      },
    ],
    sources: ['LACE-BITE', 'PS-RACE', 'DPN'],
  },
  {
    id: 'laced-tight',
    category: 'lacing',
    title: 'The laces are too tight over your forefoot',
    why: 'Tight forefoot lacing stops the foot spreading under load and squeezes the nerves and blood vessels. It is the most common cause of a foot going to sleep.',
    priority: 41,
    gate: (c) => feels(c.marks, 'numb', 'burning') || feels(c.at('arch'), 'cramp'),
    rules: [
      { ask: 'skater.tension', weight: 3, test: (c) => c.skater.tension === 'tight-forefoot' || c.skater.tension === 'tight-all', because: 'Your laces are tightest over the forefoot, or everywhere.' },
      { ask: 'skater.tension', weight: -1, test: (c) => c.skater.tension === 'even' || c.skater.tension === 'tight-ankle', because: 'Your forefoot lacing is not especially tight.' },
      { weight: 2, test: (c) => feels(c.at('ball', 'toe-tips', 'met1', 'met5'), 'numb', 'burning'), because: 'Your toes or forefoot go numb or burn.' },
      { weight: 1, test: (c) => builds(c.marks.filter((m) => m.sensation === 'numb' || m.sensation === 'burning')), because: 'It builds over several minutes.' },
      { weight: 1, test: (c) => feels(c.at('arch'), 'cramp'), because: 'Tight midfoot lacing is a common cause of arch cramp.' },
    ],
    actions: () => [zoneLacing],
    sources: ['PS-RACE', 'MILLER', 'SP-FIT'],
  },
  {
    id: 'heel-unlocked',
    category: 'lacing',
    title: 'Your heel is not locked down',
    why: 'If the heel can lift, the foot shuffles back and forth with each push. That gives heel blisters and drives the toes into the cap.',
    priority: 42,
    gate: (c) => c.has('heel-sides', 'heel-back', 'toe-tips') || c.answers.heelLift === 'slight' || c.answers.heelLift === 'clear',
    rules: [
      { ask: 'foot.heelLift', weight: 3, test: (c) => c.answers.heelLift === 'clear', because: 'Your heel clearly lifts.' },
      { ask: 'foot.heelLift', weight: 2, test: (c) => c.answers.heelLift === 'slight', because: 'Your heel lifts a few millimetres.' },
      { ask: 'foot.heelLift', weight: -2, test: (c) => c.answers.heelLift === 'none', because: 'Your heel stays down.' },
      { weight: 2, test: (c) => feels(c.at('heel-sides', 'heel-back'), 'rubbing'), because: 'You get rubbing or blisters at the heel.' },
      { ask: 'skater.lacing', weight: -2, test: (c) => c.skater.lacing === 'heel-lock', because: 'You already use a heel-lock loop.' },
      { ask: 'foot.bumps', weight: 1, test: (c) => bump(c, 'narrow-heel'), because: 'You have a narrow heel.' },
    ],
    actions: () => [heelLockLacing, fillVolume],
    sources: ['HEEL-LOCK', 'PS-RACE', 'BONT-FAQ'],
  },
  {
    id: 'met-compression',
    category: 'footbed',
    title: 'Nerves between your metatarsals are compressed',
    why: 'Squeezing or flattening the forefoot pinches the small nerves between the metatarsal heads (most often between the 3rd and 4th). It feels like burning, a pebble underfoot or numb toes.',
    priority: 43,
    gate: (c) => feels(c.at('ball', 'toe-tips', 'met1', 'met5', 'toe-tops'), 'numb', 'burning'),
    rules: [
      { weight: 3, test: (c) => feels(c.at('ball'), 'numb', 'burning'), because: 'Numbness or burning under the ball of the foot.' },
      { weight: 1, test: (c) => builds(c.at('ball', 'toe-tips')), because: 'It builds after several minutes.' },
      { ask: ['skater.bootSize', 'foot.widthMm'], weight: 1, test: (c) => (c.sizing.widthDeltaMm ?? 0) > 0, because: 'Your forefoot is wider than the charted range.' },
      { ask: 'skater.sock', weight: 1, test: (c) => c.skater.sock === 'thick', because: 'Thick socks take up forefoot room.' },
    ],
    actions: () => [metPad, zoneLacing, thinSocks],
    sources: ['MERCK', 'MET-PAD'],
  },

  /* -------------------------- alignment --------------------------- */
  {
    id: 'frame-lateral',
    category: 'alignment',
    title: 'The frame sits too far toward your little toe',
    why: 'When the frame is outside your load line, your weight falls inside it and the skate tips onto its inside edge. You fight it with the ankle, and the leg presses against the outer top of the cuff. Moving the frame toward the big toe brings it back under you.',
    priority: 50,
    opposes: 'frame-medial',
    gate: (c) =>
      c.marks.length > 0 || c.answers.ankleRoll === 'in' || c.answers.balanceTip === 'in' || c.answers.ankleRoll === 'out' || c.answers.balanceTip === 'out',
    rules: [
      { ask: 'foot.balanceTip', weight: 3, test: (c) => c.answers.balanceTip === 'in', because: 'In the relaxed-ankle stand, the skate falls onto its inside edge.' },
      { ask: 'foot.ankleRoll', weight: 3, test: (c) => c.answers.ankleRoll === 'in', because: 'Gliding on one foot, the ankle collapses inward.' },
      { weight: 2, test: (c) => c.has('cuff-outer'), because: 'Pressure at the top of the outer cuff is the classic sign of a skate tipping inward (Nettracing).' },
      { weight: 1, test: (c) => skatingOnly(c.at('lat-malleolus')), because: 'Outer ankle-bone pressure while skating often eases when the frame moves 1–2 mm toward the big toe (Cádomotus).' },
      { ask: 'foot.balanceTip', weight: -3, test: (c) => c.answers.balanceTip === 'out', because: 'The skate falls outward in the relaxed stand.' },
      { ask: 'foot.ankleRoll', weight: -3, test: (c) => c.answers.ankleRoll === 'out', because: 'The ankle rolls outward when gliding.' },
      { ask: 'foot.balanceTip', weight: -1, test: (c) => c.answers.balanceTip === 'stable', because: 'The skate balances upright in the relaxed stand.' },
      { ask: 'foot.ankleRoll', weight: -1, test: (c) => c.answers.ankleRoll === 'neutral', because: 'The ankle stays upright when gliding.' },
      { weight: 1, test: (c) => c.foot.frame.frontMm >= 2, because: (c) => `The front of the frame is already ${c.foot.frame.frontMm} mm toward the little toe from Bont’s baseline.` },
      { ask: ['foot.arch', 'skater.insole'], weight: -1, test: (c) => c.answers.arch === 'low' && c.skater.insole === 'stock', because: 'A flat arch on the stock insole can make the ankle roll in on its own. Support the arch first.' },
    ],
    actions: (c, score) => {
      const s = frameStep(c, score, 'in')
      return [...baselineFirst(c), frameMove(c.boot, 'medial', s.front, s.rear)]
    },
    sources: ['BONT-MAN', 'NETT', 'ILW-FRAME', 'PS-RACE', 'PS-FIT', 'BEGG-SHIM', 'SSPEI', 'IW-STRIDE'],
  },
  {
    id: 'frame-medial',
    category: 'alignment',
    title: 'The frame sits too far toward your big toe',
    why: 'When the frame is inside your load line, your weight falls outside it and the skate rolls onto its outside edge. The outer calf works to hold the ankle straight and the leg presses against the inner top of the cuff.',
    priority: 51,
    opposes: 'frame-lateral',
    gate: (c) =>
      c.marks.length > 0 || c.answers.ankleRoll === 'in' || c.answers.balanceTip === 'in' || c.answers.ankleRoll === 'out' || c.answers.balanceTip === 'out',
    rules: [
      { ask: 'foot.balanceTip', weight: 3, test: (c) => c.answers.balanceTip === 'out', because: 'In the relaxed-ankle stand, the skate falls onto its outside edge.' },
      { ask: 'foot.ankleRoll', weight: 3, test: (c) => c.answers.ankleRoll === 'out', because: 'Gliding on one foot, the ankle rolls outward.' },
      { weight: 2, test: (c) => c.has('cuff-inner'), because: 'Pressure at the top of the inner cuff is the classic sign of a skate rolling outward (Nettracing).' },
      {
        weight: 1,
        // On the left skate, corner-only outer pressure is normal: that skate turns on its outside edge.
        test: (c) => skatingOnly(c.at('met5', 'met5-base')) && !(c.side === 'L' && only(c.at('met5', 'met5-base'), 'corners')),
        because: 'Outer-forefoot pressure only while skating fits a skate rolling onto its outside edge.',
      },
      { ask: 'foot.balanceTip', weight: -3, test: (c) => c.answers.balanceTip === 'in', because: 'The skate falls inward in the relaxed stand.' },
      { ask: 'foot.ankleRoll', weight: -3, test: (c) => c.answers.ankleRoll === 'in', because: 'The ankle collapses inward when gliding.' },
      { ask: 'foot.balanceTip', weight: -1, test: (c) => c.answers.balanceTip === 'stable', because: 'The skate balances upright in the relaxed stand.' },
      { ask: 'foot.ankleRoll', weight: -1, test: (c) => c.answers.ankleRoll === 'neutral', because: 'The ankle stays upright when gliding.' },
      { weight: 1, test: (c) => c.foot.frame.frontMm <= -6, because: (c) => `The front of the frame is already ${-c.foot.frame.frontMm} mm toward the big toe, inside even Begg’s line.` },
    ],
    actions: (c, score) => {
      const s = frameStep(c, score, 'out')
      return [...baselineFirst(c), frameMove(c.boot, 'lateral', s.front, s.rear)]
    },
    sources: ['BONT-MAN', 'NETT', 'ILW-FRAME', 'PS-FIT', 'BEGG-SHIM'],
  },
  {
    id: 'frame-forward',
    category: 'alignment',
    title: 'The frame sits too far forward',
    why: 'With more frame ahead of the boot than behind it, the push tends to finish through the front wheel and the toes. Begg recommends equal overhang, or slightly more behind.',
    priority: 55,
    gate: (c) => c.foot.frame.foreAftMm >= 2 && c.has('toe-tips', 'ball'),
    rules: [
      { weight: 2, test: (c) => c.foot.frame.foreAftMm >= 2, because: (c) => `The frame is set ${c.foot.frame.foreAftMm} mm forward of centre.` },
      { weight: 1, test: (c) => during(c.at('toe-tips', 'ball'), 'pushoff'), because: 'Forefoot or toe pain at push-off.' },
      { ask: 'foot.wear', weight: 1, test: (c) => c.answers.wear === 'front-inside', because: 'The front wheel wears first on its inside edge.' },
    ],
    actions: (c) => [
      {
        id: 'frame-center-fa',
        stage: 3,
        title: 'Centre the frame fore and aft',
        steps: [
          'Slide the frame back so the overhang in front of the toe and behind the heel is equal. If it cannot be equal, leave the longer overhang behind (Begg).',
          'No more than about three-quarters of a wheel should stick out at either end.',
        ],
        reversible: 'yes',
        effort: 'minutes',
        frameDelta: { foreAftMm: -c.foot.frame.foreAftMm },
      },
    ],
    sources: ['BEGG-FA', 'INLINECZ'],
  },
  {
    id: 'frame-back',
    category: 'alignment',
    title: 'The frame sits too far back',
    why: 'A frame set far back puts you behind your push and can load the front of the ankle and shin as you lean forward to stay balanced.',
    priority: 56,
    gate: (c) => c.foot.frame.foreAftMm <= -4 && c.has('instep', 'cuff-front'),
    rules: [
      { weight: 2, test: (c) => c.foot.frame.foreAftMm <= -4, because: (c) => `The frame is set ${-c.foot.frame.foreAftMm} mm back from centre.` },
      { weight: 1, test: (c) => c.has('instep', 'cuff-front'), because: 'Pain at the front of the ankle or top of the foot.' },
    ],
    actions: (c) => [
      {
        id: 'frame-center-fa',
        stage: 3,
        title: 'Centre the frame fore and aft',
        steps: [
          'Slide the frame forward until the overhang is close to equal front and back, keeping any extra behind the heel (Begg).',
        ],
        reversible: 'yes',
        effort: 'minutes',
        frameDelta: { foreAftMm: -c.foot.frame.foreAftMm },
      },
    ],
    sources: ['BEGG-FA', 'INLINECZ'],
  },

  /* -------------------------- technique --------------------------- */
  {
    id: 'toe-push',
    category: 'technique',
    title: 'You finish the push off your toes',
    why: 'Pushing back through the toe instead of sideways through the heel lifts the heel in the boot. Bont names this, with oversized boots, as the main cause of heel blisters, and it jams the toes forward.',
    priority: 60,
    gate: (c) => c.has('heel-sides', 'heel-back', 'toe-tips', 'ball') || c.skater.toePush === 'yes' || c.answers.wear === 'front-inside',
    rules: [
      { ask: 'skater.toePush', weight: 3, test: (c) => c.skater.toePush === 'yes', because: 'A coach or video shows you pushing off the toes.' },
      { ask: 'skater.toePush', weight: -2, test: (c) => c.skater.toePush === 'no', because: 'A coach or video says you push through the heel.' },
      { ask: 'foot.wear', weight: 3, test: (c) => c.answers.wear === 'front-inside', because: 'The front wheel wears first on its inside edge, which is the signature of toe-pushing (Begg).' },
      { ask: 'foot.wear', weight: -1, test: (c) => c.answers.wear === 'rear-first', because: 'Your rear wheels wear first, which goes with a heel-driven push.' },
      { weight: 2, test: (c) => feels(c.at('heel-sides', 'heel-back'), 'rubbing'), because: 'Heel blisters: Bont names toe-pushing as the main technique cause.' },
      { weight: 2, test: (c) => during(c.at('toe-tips'), 'pushoff'), because: 'Toe-tip pain at push-off.' },
      { weight: 1, test: (c) => during(c.at('ball'), 'pushoff'), because: 'Ball-of-foot pain at push-off.' },
      { ask: 'foot.heelLift', weight: 1, test: (c) => c.answers.heelLift === 'slight', because: 'A little heel lift that appears only during the push.' },
    ],
    actions: () => [
      {
        id: 'heel-push',
        stage: 5,
        title: 'Push to the side through your heel',
        steps: [
          'Bont’s cue: lift your toes inside the boot and push to the side with your heels.',
          'Drill: one-foot glides with the toes lifted, then side pushes where the whole frame leaves the ground at once.',
          'Film from the side. The push should end with the frame flat, not tipping onto the front wheel.',
        ],
        reversible: 'yes',
        effort: 'minutes',
      },
    ],
    sources: ['BONT-FAQ', 'PLETT-TOE', 'PLETT-BL', 'BEGG-WEAR'],
  },
  {
    id: 'hard-landing',
    category: 'technique',
    title: 'You set the skate down hard on the rear wheel',
    why: 'Landing heel-first on the back wheel slams the heel fat pad on every stroke. Powerslide links heel-bottom pain to this before anything else.',
    priority: 61,
    gate: (c) => c.has('heel-bottom'),
    rules: [
      { weight: 3, test: (c) => c.has('heel-bottom'), because: 'Bruising pain under the heel.' },
      { ask: 'skater.sitsBack', weight: 2, test: (c) => c.skater.sitsBack === 'yes', because: 'Your weight sits back on your heels.' },
      { ask: 'skater.insole', weight: 1, test: (c) => c.skater.insole === 'stock', because: 'The thin, firm stock insole gives little cushioning.' },
      { weight: -1, test: (c) => isStatic(c.at('heel-bottom')), because: 'It also hurts standing still, which landing alone would not cause.' },
    ],
    actions: () => [
      {
        id: 'soft-set-down',
        stage: 5,
        title: 'Set the skate down flat and quietly',
        steps: [
          'Place the whole frame down under your hip, not out in front on the rear wheel.',
          'Bend the ankle as you set down so the landing is absorbed. Listen for a quiet set-down.',
        ],
        reversible: 'yes',
        effort: 'minutes',
      },
      {
        id: 'heel-cushion',
        stage: 1,
        title: 'Add a thin heel cushion',
        steps: [
          'Put a thin gel or poron heel pad under the insole while the bruise settles.',
          'Check the heel still sits deep in the heel cup afterwards.',
        ],
        reversible: 'yes',
        effort: 'minutes',
      },
    ],
    sources: ['PS-RACE', 'MILLER'],
  },
  {
    id: 'toe-grip',
    category: 'technique',
    title: 'You grip with your toes',
    why: 'Clenching the toes for balance keeps the small foot muscles working non-stop, which cramps the arch and toes.',
    priority: 62,
    gate: (c) => feels(c.marks, 'cramp') || c.skater.toeGrip === 'yes',
    rules: [
      { ask: 'skater.toeGrip', weight: 3, test: (c) => c.skater.toeGrip === 'yes', because: 'You notice your toes clenching.' },
      { ask: 'skater.toeGrip', weight: -2, test: (c) => c.skater.toeGrip === 'no', because: 'You don’t clench your toes.' },
      { weight: 2, test: (c) => feels(c.at('arch', 'toe-tips', 'toe-tops'), 'cramp'), because: 'Cramping in the arch or toes.' },
      { ask: 'skater.level', weight: 1, test: (c) => c.skater.level === 'new', because: 'It is common in the first year of skating.' },
    ],
    actions: () => [
      {
        id: 'relax-toes',
        stage: 5,
        title: 'Relax the toes and strengthen the foot',
        steps: [
          'On every straight, wiggle your toes once inside the boot to check they are loose.',
          'Off skates: short-foot holds and towel curls, 3 sets a day, to build the small foot muscles.',
        ],
        reversible: 'yes',
        effort: 'minutes',
      },
    ],
    sources: ['MILLER'],
  },
  {
    id: 'ankle-strength',
    category: 'technique',
    title: 'Your ankle gives way from fatigue or technique',
    why: 'If the skate balances upright when you stand relaxed but folds while gliding, the set-up is probably fine and the ankle is losing the fight. Moving the frame will not fix that.',
    priority: 63,
    gate: (c) => c.answers.ankleRoll === 'in' || c.answers.ankleRoll === 'out',
    rules: [
      { ask: 'foot.balanceTip', weight: 3, test: (c) => c.answers.balanceTip === 'stable', because: 'The skate balances upright in the relaxed stand, but the ankle folds while gliding.' },
      { ask: 'skater.level', weight: 2, test: (c) => c.skater.level === 'new', because: 'In the first year, ankles often fold from strength rather than set-up.' },
      { weight: 1, test: (c) => builds(c.marks), because: 'Symptoms grow as you tire.' },
      { ask: 'foot.balanceTip', weight: -2, test: (c) => c.answers.balanceTip === c.answers.ankleRoll, because: 'The skate tips the same way when standing relaxed, so set-up is involved.' },
    ],
    actions: () => [
      {
        id: 'ankle-work',
        stage: 5,
        title: 'Build ankle control before chasing the set-up',
        steps: [
          'Off skates: single-leg balance on a pillow, 3 × 30 s per foot, eyes open then closed.',
          'On skates: one-foot glides along a painted line, holding the frame upright. Note which way you drift.',
          'Re-test after two weeks before moving the frame.',
        ],
        reversible: 'yes',
        effort: 'minutes',
      },
    ],
    sources: ['NETT', 'PS-RACE'],
  },
  {
    id: 'shin-posture',
    category: 'technique',
    title: 'Your posture loads the front of the ankle',
    why: 'Skating with straight knees and a forward bend at the waist keeps the shin pressed into the top of the boot and overworks the muscle at the front of the shin.',
    priority: 64,
    gate: (c) => c.has('cuff-front'),
    rules: [
      { ask: 'skater.upright', weight: 2, test: (c) => c.skater.upright === 'yes', because: 'You skate fairly upright.' },
      { ask: 'skater.sessions', weight: 1, test: (c) => c.skater.sessions === 'few', because: 'Shin ache is common in the first sessions on low race boots.' },
      { weight: 1, test: (c) => skatingOnly(c.at('cuff-front')), because: 'It only appears while skating.' },
    ],
    actions: () => [
      {
        id: 'knee-bend',
        stage: 5,
        title: 'Sit lower: bend the knees, not the waist',
        steps: [
          'Aim for a knee angle near 100–110° in the basic position, with the ankle flexed and the shin resting on the tongue, not jammed into it.',
          'Loosen the top eyelet one notch so the ankle can flex.',
          'Powerslide suggests a pitch block under the front mount for shin pain. Inline Planet suggests a shim at the back, so treat pitch as a later experiment.',
        ],
        reversible: 'yes',
        effort: 'minutes',
      },
    ],
    sources: ['MILLER', 'PS-RACE'],
  },
  {
    id: 'corner-wall',
    category: 'technique',
    title: 'Corners overload one wall of the boot',
    why: 'Speed skating turns left. In corners the left skate rides its outside edge and the right skate its inside edge, so one wall of each boot carries the turn. Pain only in corners on that wall is edge load more than shape.',
    priority: 65,
    gate: (c) => loadedWall(c).some((z) => c.has(z)),
    rules: [
      { weight: 3, test: (c) => only(c.at(...loadedWall(c)), 'corners'), because: (c) => `Pain on the ${c.side === 'L' ? 'outer' : 'inner'} wall of the ${c.side === 'L' ? 'left' : 'right'} boot appears only in corners.` },
      { weight: -2, test: (c) => isStatic(c.at(...loadedWall(c))), because: 'It also hurts standing still, so shape is involved.' },
      { ask: 'skater.level', weight: 1, test: (c) => c.skater.level === 'racing', because: 'Racing speeds mean deeper lean and more load on that wall.' },
    ],
    actions: (c) => {
      const zone = loadedWall(c).find((z) => c.has(z)) ?? loadedWall(c)[0]
      return [
        {
          id: `corner-relief:${zone}`,
          stage: 4,
          title: `Relieve the ${name(zone)} for cornering`,
          steps: [
            `Pad around the ${name(zone)} for a session to confirm it is the spot carrying the turn.`,
            'If padding helps, stretch that spot slightly. Corner load concentrates on a bony point, so a small change often ends it.',
            'Keep the ankle stacked over the skate in crossovers instead of letting it fold into the wall.',
          ],
          reversible: 'mostly',
          effort: 'an hour',
        },
      ]
    },
    sources: ['MECH'],
  },
]

function ankleHeight(c: Ctx, zone: 'med-malleolus' | 'lat-malleolus'): Action {
  const where = c.at(zone).find((m) => m.where)?.where
  const steps =
    where === 'below'
      ? [
          'It hurts below the bone, so the bone sits low in the cuff’s pocket. Raise the foot: add a 2–3 mm heel pad under the insole, or use a thicker footbed.',
          'Skate one session and check the pressure has moved into the pocket.',
        ]
      : where === 'above'
        ? [
            'It hurts above the bone, so the bone sits high in the pocket. Lower the foot: remove the insole for one session, or use a thinner one.',
            'If that helps, keep a thinner insole. Watch that the toes do not crowd the toe cap.',
          ]
        : [
            'Feel exactly where it hurts: below the bone, on it, or above it.',
            'Below the bone: raise the foot with a 2–3 mm heel pad or thicker footbed. Above it: lower the foot by removing or thinning the insole (Powerslide).',
            'Directly on the bone: the pocket is too tight. Use a donut pad, then stretch.',
          ]
  return {
    id: `ankle-height:${zone}`,
    stage: 1,
    title: where === 'below' ? 'Raise the foot in the boot' : where === 'above' ? 'Lower the foot in the boot' : 'Check where on the ankle bone it hurts',
    steps,
    reversible: 'yes',
    effort: 'minutes',
  }
}
