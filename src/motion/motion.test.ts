import { describe, expect, it } from 'vitest'
import { EXAMPLE_SESSION } from '../state/examples'
import { BODY, SCENARIOS, apply, pose, sample, type ScenarioId } from './kinematics'
import { cycleDose, matchForms } from './load'

const IDS = Object.keys(SCENARIOS) as ScenarioId[]
const WHEELS = [-0.155, -0.052, 0.052, 0.155]

describe('stroke kinematics', () => {
  it('interpolates keyframes periodically without overshoot', () => {
    const keys: [number, number][] = [
      [0, 0],
      [0.5, 1],
    ]
    for (let p = 0; p < 1; p += 0.01) {
      const v = sample(keys, p)
      expect(v).toBeGreaterThanOrEqual(-1e-9)
      expect(v).toBeLessThanOrEqual(1 + 1e-9)
    }
    expect(sample(keys, 0.5)).toBeCloseTo(1)
    expect(sample(keys, 1)).toBeCloseTo(0)
  })

  it('keeps grounded skates on the ground and legs connected in every scenario', () => {
    for (const id of IDS) {
      for (let i = 0; i < 48; i++) {
        const p = pose(id, i / 48)
        for (const leg of [p.legs.L, p.legs.R]) {
          const sk = leg.skate
          const lowest = Math.min(...WHEELS.map((x) => sk.contact[1] + apply(sk.rot, [x, 0, 0])[1]))
          if (sk.onGround) expect(lowest, `${id} ${leg.side} @${i}`).toBeCloseTo(0, 3)
          else expect(lowest).toBeGreaterThanOrEqual(-1e-3)
          // Thigh and shank keep their lengths, so the shin meets the boot.
          const thigh = Math.hypot(...leg.knee.map((v, k) => v - leg.hip[k]))
          const shank = Math.hypot(...leg.ankle.map((v, k) => v - leg.knee[k]))
          expect(thigh).toBeCloseTo(BODY.thigh, 2)
          expect(shank).toBeCloseTo(BODY.shank, 2)
        }
      }
    }
  })

  it('good form glides with a deep knee and extends through the push', () => {
    const glide = pose('good', 0.25).legs.R
    expect(glide.phase).toBe('Glide')
    expect(glide.kneeAngle).toBeGreaterThan(90)
    expect(glide.kneeAngle).toBeLessThan(120)
    const pushEnd = pose('good', 0.67).legs.R
    expect(pushEnd.phase).toBe('Push')
    expect(pushEnd.kneeAngle).toBeGreaterThan(135)
    expect(pushEnd.edge).toBeGreaterThan(30)
  })

  it('the collapsing ankle shows as the boot rolling in under an upright shin', () => {
    expect(pose('ankle-in', 0.25).legs.R.collapse).toBeGreaterThan(pose('good', 0.25).legs.R.collapse + 5)
    expect(pose('ankle-out', 0.25).legs.R.collapse).toBeLessThan(pose('good', 0.25).legs.R.collapse - 5)
  })
})

describe('load model', () => {
  const good = cycleDose('good')
  const more = (id: ScenarioId, side: 'L' | 'R', zone: Parameters<typeof cycleDose>[0] extends never ? never : keyof typeof good.R) =>
    cycleDose(id)[side][zone] - good[side][zone]

  it('maps each form to the spots the fitting rules associate with it', () => {
    expect(more('ankle-in', 'R', 'cuff-outer')).toBeGreaterThan(0.1)
    expect(more('ankle-in', 'R', 'navicular')).toBeGreaterThan(0)
    expect(more('ankle-out', 'R', 'cuff-inner')).toBeGreaterThan(0.1)
    expect(more('ankle-out', 'R', 'met5')).toBeGreaterThan(0)
    expect(more('toe-push', 'R', 'toe-tips')).toBeGreaterThan(0.02)
    expect(more('toe-push', 'R', 'heel-sides')).toBeGreaterThan(0.02)
    expect(more('sit-back', 'R', 'heel-bottom')).toBeGreaterThan(0.02)
    expect(more('upright', 'R', 'cuff-front')).toBeGreaterThan(0.1)
  })

  it('corners load the left skate’s outer wall and the right skate’s inner wall', () => {
    const c = cycleDose('corner')
    expect(c.L.met5).toBeGreaterThan(c.R.met5)
    expect(c.R.met1).toBeGreaterThan(c.L.met1)
  })

  it('ranks the form that best explains the example marks first', () => {
    const marks = { L: EXAMPLE_SESSION.feet.L.marks, R: EXAMPLE_SESSION.feet.R.marks }
    const ranked = matchForms(marks, IDS)
    expect(ranked[0].id).toBe('ankle-in')
    expect(ranked[0].spots[0]).toMatchObject({ side: 'R', zone: 'cuff-outer' })
  })
})
