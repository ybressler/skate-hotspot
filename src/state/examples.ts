import type { FootState, SessionState } from '../domain/types'

const emptyFoot = (): FootState => ({
  answers: {},
  frame: { frontMm: 0, rearMm: 0, foreAftMm: 0 },
  marks: [],
})

export function blankSession(): SessionState {
  return {
    version: 1,
    isExample: false,
    skater: { kind: 'speed', boot: 'bont-eclipse' },
    feet: { L: emptyFoot(), R: emptyFoot() },
  }
}

/**
 * Example shown on first load, clearly labelled as an example in the UI.
 * A club skater in size 265 Eclipses: the right skate tips inward with
 * outer-cuff pressure; the left has a little-toe joint that hurts standing.
 */
export const EXAMPLE_SESSION: SessionState = {
  version: 1,
  isExample: true,
  skater: {
    kind: 'speed',
    boot: 'bont-eclipse',
    level: 'club',
    bootSize: 265,
    heatMolded: 'once',
    sessions: 'some',
    insole: 'stock',
    sock: 'thin',
    lacing: 'standard',
    tension: 'even',
    wheels: '4x110',
    frameSet: 'baseline',
    toePush: 'no',
  },
  feet: {
    R: {
      answers: {
        lengthMm: 263,
        widthMm: 104,
        arch: 'normal',
        instep: 'normal',
        bumps: [],
        ankleRoll: 'in',
        balanceTip: 'in',
        heelLift: 'none',
        toeRoom: 'touch',
        stretched: [],
      },
      frame: { frontMm: 1.5, rearMm: 0.5, foreAftMm: 0 },
      marks: [
        { id: 'ex1', zone: 'cuff-outer', sensation: 'pressure', severity: 2, moments: ['straights', 'corners'], onset: 'minutes' },
        { id: 'ex2', zone: 'lat-malleolus', sensation: 'pressure', severity: 1, moments: ['straights'], onset: 'late' },
      ],
    },
    L: {
      answers: {
        lengthMm: 265,
        widthMm: 107,
        arch: 'normal',
        instep: 'normal',
        bumps: ['tailors-bunion'],
        ankleRoll: 'neutral',
        balanceTip: 'stable',
        heelLift: 'none',
        toeRoom: 'touch',
        stretched: [],
      },
      frame: { frontMm: 0, rearMm: 0, foreAftMm: 0 },
      marks: [
        { id: 'ex3', zone: 'met5', sensation: 'pressure', severity: 2, moments: ['standing', 'straights', 'corners'], onset: 'immediate' },
      ],
    },
  },
}
