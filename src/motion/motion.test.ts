import { describe, expect, it } from 'vitest'
import { EXAMPLE_SESSION } from '../state/examples'
import { BODY, DEFAULT_GEO, SCENARIOS, apply, geoFor, pose, sample, type ScenarioId } from './kinematics'
import { cycleDose, matchForms } from './load'

const IDS = Object.keys(SCENARIOS) as ScenarioId[]
const dist = (a: number[], b: number[]) => Math.hypot(...a.map((v, k) => v - b[k]))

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

  it('keeps grounded skates on the ground and legs connected in every scenario and wheel setup', () => {
    const geos = [DEFAULT_GEO, geoFor('3x125', 'speed'), geoFor('4x80', 'urban')]
    for (const geo of geos)
    for (const id of IDS) {
      for (let i = 0; i < 24; i++) {
        const p = pose(id, i / 24, { geo })
        for (const leg of [p.legs.L, p.legs.R]) {
          const sk = leg.skate
          const lowest = Math.min(...geo.wheelX.map((x) => sk.contact[1] + apply(sk.rot, [x, 0, 0])[1]))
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

  it('a leg fault can be shown on one skate only', () => {
    for (const t of [0.1, 0.3, 0.6, 0.9]) {
      const one = pose('ankle-in', t, { side: 'R' })
      const good = pose('good', t)
      expect(one.legs.L.edge).toBeCloseTo(good.legs.L.edge, 6)
      expect(one.legs.R.edge).not.toBeCloseTo(good.legs.R.edge, 1)
    }
  })

  it('blending the arms keeps their segment lengths', () => {
    for (const arms of [0, 0.3, 0.5, 0.8, 1]) {
      const p = pose('good', 0.3, { arms })
      for (const i of [0, 1] as const) {
        expect(dist(p.elbows[i], p.shoulders[i])).toBeCloseTo(BODY.upperArm, 3)
        expect(dist(p.hands[i], p.elbows[i])).toBeCloseTo(BODY.forearm, 3)
      }
    }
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

  it('ranks the form that best explains the example marks first, on the right skate', () => {
    const marks = { L: EXAMPLE_SESSION.feet.L.marks, R: EXAMPLE_SESSION.feet.R.marks }
    const ranked = matchForms(marks, IDS)
    expect(ranked[0].id).toBe('ankle-in')
    expect(ranked[0].side).toBe('R')
    expect(ranked[0].spots[0]).toMatchObject({ side: 'R', zone: 'cuff-outer' })
  })

  it('pain on one foot is explained by a fault on that foot only', () => {
    const mark = { id: 'm', zone: 'med-malleolus' as const, sensation: 'pressure' as const, severity: 2 as const, moments: ['straights' as const], onset: 'minutes' as const }
    const ranked = matchForms({ L: [], R: [mark] }, IDS)
    const ankleIn = ranked.find((m) => m.id === 'ankle-in')!
    expect(ankleIn.side).toBe('R')
  })
})
