import { describe, expect, it } from 'vitest'
import { analyseSizing } from '../domain/sizing'
import { BOOTS, normalizeSkater } from '../domain/equipment'
import type { FootAnswers, PainMark, SessionState, SkaterAnswers } from '../domain/types'
import { EXAMPLE_SESSION, blankSession } from '../state/examples'
import { applyFix } from '../state/store'
import { diagnose } from './engine'
import { HYPOTHESES } from './knowledge'
import { SOURCES } from './sources'

function session(opts: {
  skater?: Partial<SkaterAnswers>
  answers?: Partial<FootAnswers>
  marks?: Omit<PainMark, 'id'>[]
  frame?: Partial<SessionState['feet']['R']['frame']>
}): SessionState {
  const s = blankSession()
  s.skater = { ...s.skater, ...opts.skater }
  s.feet.R.answers = { ...s.feet.R.answers, ...opts.answers }
  s.feet.R.frame = { ...s.feet.R.frame, ...opts.frame }
  s.feet.R.marks = (opts.marks ?? []).map((m, i) => ({ id: `m${i}`, ...m }))
  return s
}

const ids = (s: SessionState, side: 'L' | 'R' = 'R') => diagnose(s, side).reported.map((f) => f.hyp.id)

describe('knowledge base integrity', () => {
  it('has unique hypothesis ids and valid opposes links', () => {
    const all = HYPOTHESES.map((h) => h.id)
    expect(new Set(all).size).toBe(all.length)
    for (const h of HYPOTHESES) if (h.opposes) expect(all).toContain(h.opposes)
  })

  it('cites only known sources', () => {
    for (const h of HYPOTHESES) for (const k of h.sources) expect(SOURCES[k], `${h.id} → ${k}`).toBeDefined()
  })
})

describe('diagnose', () => {
  it('is deterministic', () => {
    const a = diagnose(EXAMPLE_SESSION, 'R')
    const b = diagnose(structuredClone(EXAMPLE_SESSION), 'R')
    expect(a.reported.map((f) => [f.hyp.id, f.score])).toEqual(b.reported.map((f) => [f.hyp.id, f.score]))
    expect(a.next?.action.id).toBe(b.next?.action.id)
  })

  it('reads a pin as the spot nearest to it, and copes with a pin and a spot on the same spot', () => {
    const spot = { zone: 'lat-malleolus' as const, sensation: 'pressure' as const, severity: 2 as const, moments: ['corners' as const], onset: 'minutes' as const }
    const pin = { ...spot, pin: { u: 0.16, v: 0.42, h: 58, view: 'lateral' as const } }
    const result = (s: SessionState) => {
      const d = diagnose(s, 'R')
      return [d.reported.map((f) => [f.hyp.id, f.score]), d.next?.action.id]
    }
    expect(result(session({ marks: [pin] }))).toEqual(result(session({ marks: [spot] })))
    const both = session({ marks: [spot, { ...pin, severity: 3 }, { ...pin, severity: 1 }] })
    expect(result(both)).toEqual(result(structuredClone(both)))
    expect(ids(both)[0]).toBe(ids(session({ marks: [{ ...spot, severity: 3 }] }))[0])
  })

  it('example right foot: skate tips in → move the frame toward the big toe, front first', () => {
    const d = diagnose(EXAMPLE_SESSION, 'R')
    expect(d.reported[0].hyp.id).toBe('frame-lateral')
    expect(d.reported[0].confidence).toBe('strong')
    expect(d.next?.action.id).toBe('frame-medial')
    // Stand test and glide agree, so 1 mm front and 0.5 mm rear (2:1).
    expect(d.proposedFrame).toEqual({ frontMm: 0.5, rearMm: 0, foreAftMm: 0 })
  })

  it('example left foot: a standing little-toe bump → pad first, stretch later', () => {
    const d = diagnose(EXAMPLE_SESSION, 'L')
    expect(d.reported[0].hyp.id).toBe('bump-met5')
    expect(d.next?.action.id).toBe('donut:met5')
    expect(d.plan.map((s) => s.action.id)).toContain('stretch:met5')
    expect(d.proposedFrame).toBeUndefined()
  })

  it('a foot longer than the size range flags the boot as short and suggests the next size', () => {
    const s = session({
      skater: { bootSize: 265 },
      answers: { lengthMm: 270, toeRoom: 'curled' },
      marks: [{ zone: 'toe-tips', sensation: 'pressure', severity: 2, moments: ['standing'], onset: 'immediate' }],
    })
    const d = diagnose(s, 'R')
    expect(d.reported[0].hyp.id).toBe('size-short')
    expect(d.plan.find((p) => p.action.id === 'resize')?.action.title).toContain('270')
    expect(d.next?.action.stage).toBe(0)
  })

  it('heel blisters plus front-wheel inside wear point to toe-pushing', () => {
    const s = session({
      answers: { wear: 'front-inside', heelLift: 'slight' },
      marks: [{ zone: 'heel-sides', sensation: 'rubbing', severity: 2, moments: ['pushoff'], onset: 'minutes' }],
    })
    expect(ids(s)[0]).toBe('toe-push')
  })

  it('a flat arch on the stock insole is supported before the frame is moved', () => {
    const s = session({
      skater: { insole: 'stock' },
      answers: { arch: 'low', ankleRoll: 'in' },
      marks: [{ zone: 'navicular', sensation: 'pressure', severity: 2, moments: ['straights'], onset: 'minutes' }],
    })
    const d = diagnose(s, 'R')
    expect(d.reported.map((f) => f.hyp.id)).toContain('arch-collapse')
    expect(d.next?.action.id).toBe('arch-support')
  })

  it('stable when standing but collapsing in the glide reads as ankle strength, not set-up', () => {
    const s = session({
      skater: { level: 'new' },
      answers: { ankleRoll: 'in', balanceTip: 'stable' },
      marks: [{ zone: 'cuff-outer', sensation: 'pressure', severity: 1, moments: ['straights'], onset: 'late' }],
    })
    const d = diagnose(s, 'R')
    const strength = d.findings.find((f) => f.hyp.id === 'ankle-strength')!
    const frame = d.findings.find((f) => f.hyp.id === 'frame-lateral')!
    expect(strength.score).toBeGreaterThan(frame.score)
  })

  it('evidence pointing both ways offsets the two frame directions', () => {
    const s = session({
      marks: [
        { zone: 'cuff-inner', sensation: 'pressure', severity: 2, moments: ['corners'], onset: 'minutes' },
        { zone: 'cuff-outer', sensation: 'pressure', severity: 2, moments: ['straights'], onset: 'minutes' },
      ],
    })
    const d = diagnose(s, 'R')
    const lat = d.findings.find((f) => f.hyp.id === 'frame-lateral')!
    expect(lat.offsetBy?.hyp).toBe('frame-medial')
    expect(lat.score).toBe(lat.rawScore / 2)
    expect(d.proposedFrame).toBeUndefined()
  })

  it('corner-only pain on the wall the turn loads is recognised per foot', () => {
    const left = blankSession()
    left.feet.L.marks = [{ id: 'a', zone: 'met5', sensation: 'pressure', severity: 2, moments: ['corners'], onset: 'minutes' }]
    expect(diagnose(left, 'L').reported.map((f) => f.hyp.id)).toContain('corner-wall')
    const right = blankSession()
    right.feet.R.marks = [{ id: 'a', zone: 'met5', sensation: 'pressure', severity: 2, moments: ['corners'], onset: 'minutes' }]
    expect(diagnose(right, 'R').findings.map((f) => f.hyp.id)).not.toContain('corner-wall')
  })

  it('ankle-bone pain below the bone recommends raising the foot', () => {
    const s = session({
      marks: [{ zone: 'med-malleolus', sensation: 'pressure', severity: 2, moments: ['standing'], onset: 'immediate', where: 'below' }],
    })
    const d = diagnose(s, 'R')
    expect(d.reported[0].hyp.id).toBe('malleolus-med')
    expect(d.next?.action.title).toBe('Raise the foot in the boot')
  })

  it('corner-only outer pressure on the left skate is not read as a frame problem', () => {
    const s = blankSession()
    s.feet.L.marks = [{ id: 'a', zone: 'met5', sensation: 'pressure', severity: 2, moments: ['corners'], onset: 'minutes' }]
    const medial = diagnose(s, 'L').findings.find((f) => f.hyp.id === 'frame-medial')
    expect(medial?.score ?? 0).toBeLessThanOrEqual(0)
  })

  it('arch pressure on a supportive footbed points at the footbed, not at missing support', () => {
    const s = session({
      skater: { insole: 'custom' },
      marks: [{ zone: 'arch', sensation: 'pressure', severity: 2, moments: ['standing'], onset: 'immediate' }],
    })
    const d = diagnose(s, 'R')
    expect(d.reported[0].hyp.id).toBe('arch-overpressure')
    expect(d.findings.find((f) => f.hyp.id === 'arch-collapse')?.score ?? 0).toBeLessThan(d.reported[0].score)
  })

  it('severe numbness raises a medical flag', () => {
    const s = session({ marks: [{ zone: 'ball', sensation: 'numb', severity: 3, moments: ['straights'], onset: 'late' }] })
    expect(diagnose(s, 'R').redFlags.length).toBeGreaterThan(0)
  })

  it('asks the question that would best separate the leading findings', () => {
    const s = session({ marks: [{ zone: 'cuff-outer', sensation: 'pressure', severity: 2, moments: ['straights'], onset: 'minutes' }] })
    const q = diagnose(s, 'R').questions
    expect(q).toContain('foot.balanceTip')
    expect(q).toContain('foot.ankleRoll')
  })

  it('reports nothing for an empty session', () => {
    const d = diagnose(blankSession(), 'R')
    expect(d.reported).toHaveLength(0)
    expect(d.next).toBeUndefined()
  })
})

describe('making a change', () => {
  it('applying the frame move updates the frame, asks for a re-test and logs it', () => {
    const dx = diagnose(EXAMPLE_SESSION, 'R')
    const after = applyFix(EXAMPLE_SESSION, 'R', dx.next!.action, '2026-11-29T12:00:00.000Z')
    expect(after.feet.R.frame).toEqual({ frontMm: 0.5, rearMm: 0, foreAftMm: 0 })
    expect(after.feet.R.answers.balanceTip).toBeUndefined()
    expect(after.skater.frameSet).toBe('moved')
    expect(after.log).toHaveLength(1)
    // With the tests cleared, the engine asks for them again instead of repeating the move blindly.
    expect(diagnose(after, 'R').questions).toContain('foot.balanceTip')
  })

  it('stretching a spot records it, which lowers confidence in stretching it again', () => {
    const before = diagnose(EXAMPLE_SESSION, 'L').findings.find((f) => f.hyp.id === 'bump-met5')!.score
    const stretch = diagnose(EXAMPLE_SESSION, 'L').plan.find((p) => p.action.id === 'stretch:met5')!.action
    const after = applyFix(EXAMPLE_SESSION, 'L', stretch, '2026-11-29T12:00:00.000Z')
    expect(after.feet.L.answers.stretched).toContain('met5')
    expect(diagnose(after, 'L').findings.find((f) => f.hyp.id === 'bump-met5')!.score).toBe(before - 1)
  })

  it('heat-molding steps the molding history forward', () => {
    const mold = { id: 'heat-mold', stage: 2 as const, title: 'Heat-mold', steps: [], reversible: 'yes' as const, effort: 'an hour' as const, effect: { heatMold: true as const } }
    expect(applyFix(blankSession(), 'R', mold, 'x').skater.heatMolded).toBe('once')
    expect(applyFix(EXAMPLE_SESSION, 'R', mold, 'x').skater.heatMolded).toBe('multiple')
  })
})

describe('Bont Eclipse sizing', () => {
  it('reads the chart: size number is the longest foot length', () => {
    const r = analyseSizing({ bootSize: 265 }, { lengthMm: 263, widthMm: 104 })
    expect(r.verdict).toEqual({ length: 'snug', width: 'in-range' })
    expect(r.suggestedSize).toBe(265)
  })

  it('flags a forefoot wider than the single width', () => {
    const r = analyseSizing({ bootSize: 240 }, { lengthMm: 238, widthMm: 104 })
    expect(r.verdict.width).toBe('wide')
    expect(r.widthDeltaMm).toBe(4)
  })

  it('flags a boot a full size big', () => {
    const r = analyseSizing({ bootSize: 280 }, { lengthMm: 268 })
    expect(r.verdict.length).toBe('long')
    expect(r.suggestedSize).toBe(270)
  })
})

describe('skate types', () => {
  it('normalises old sessions to the Eclipse and a wheel setup it takes', () => {
    expect(normalizeSkater({ wheels: '4x100' as never })).toMatchObject({ kind: 'speed', boot: 'bont-eclipse', wheels: '4x110' })
    expect(normalizeSkater({ kind: 'urban', wheels: '3x125' })).toMatchObject({ boot: 'urban', wheels: '4x80' })
  })

  it('sizes urban skates in EU sizes, by length only', () => {
    const r = analyseSizing({ kind: 'urban', bootSize: 42 }, { lengthMm: 275, widthMm: 104 })
    expect(r.verdict.length).toBe('short')
    expect(r.verdict.width).toBeUndefined()
  })

  it('never tells a Slipstream owner to use the oven', () => {
    const s = session({
      skater: { kind: 'speed', boot: 'bont-slipstream', heatMolded: 'never' },
      marks: [
        { zone: 'met1', sensation: 'pressure', severity: 2, moments: ['standing'], onset: 'immediate' },
        { zone: 'met5', sensation: 'pressure', severity: 2, moments: ['standing'], onset: 'immediate' },
      ],
    })
    const mold = diagnose(s, 'R').plan.find((p) => p.action.id.startsWith('heat-mold'))!
    expect(mold.action.steps.join(' ')).toMatch(/Do not use an oven/)
  })

  it('urban frames that cannot shift sideways get a cant shim instead of a frame move', () => {
    const s = session({
      skater: { kind: 'urban' },
      answers: { ankleRoll: 'in', balanceTip: 'in' },
      marks: [{ zone: 'cuff-outer', sensation: 'pressure', severity: 2, moments: ['straights'], onset: 'minutes' }],
    })
    const ids = diagnose(s, 'R').plan.map((p) => p.action.id)
    expect(ids).toContain('cant-medial')
    expect(ids).not.toContain('frame-medial')
    expect(ids).not.toContain('set-baseline')
  })
})

describe('boot profiles', () => {
  it('cite only known sources', () => {
    for (const b of Object.values(BOOTS)) for (const k of b.sources) expect(SOURCES[k], `${b.id} → ${k}`).toBeDefined()
  })

  it('a packed-out liner is suspected for urban skates with heel lift', () => {
    const s = session({
      skater: { kind: 'urban', sessions: 'many' },
      answers: { heelLift: 'clear' },
      marks: [{ zone: 'heel-sides', sensation: 'rubbing', severity: 2, moments: ['pushoff'], onset: 'minutes' }],
    })
    expect(diagnose(s, 'R').reported[0].hyp.id).toBe('liner-packed')
  })

  it('the Semi Race III, which isn’t moldable, gets padding instead of molding', () => {
    const s = session({
      skater: { kind: 'speed', boot: 'bont-semi-race-3' },
      marks: [
        { zone: 'met1', sensation: 'pressure', severity: 2, moments: ['standing'], onset: 'immediate' },
        { zone: 'met5', sensation: 'pressure', severity: 2, moments: ['standing'], onset: 'immediate' },
      ],
    })
    const ids = diagnose(s, 'R').plan.map((p) => p.action.id)
    expect(ids.some((id) => id.startsWith('heat-mold'))).toBe(false)
    expect(ids).toContain('no-mold-padding')
  })
})
