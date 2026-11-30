import { describe, expect, it } from 'vitest'
import { EXAMPLE_SESSION, blankSession } from './examples'
import { LIMITS, sanitizeSession } from './sanitize'
import { loadSession } from './store'

const own = () => ({ ...blankSession(), isExample: false })

describe('loading a saved session', () => {
  it('round-trips what the app itself saves', () => {
    const saved = {
      ...EXAMPLE_SESSION,
      isExample: false,
      log: [{ at: '2026-11-01T10:00:00.000Z', side: 'L' as const, actionId: 'frame-out', title: 'Move the frame out' }],
    }
    expect(loadSession(JSON.stringify(saved))).toEqual(saved)
  })

  it.each([
    ['nothing is saved', null],
    ['it is empty', ''],
    ['it is not JSON', '{"version":1,'],
    ['it is a string', '"hello"'],
    ['it is an array', '[1,2,3]'],
    ['it is null', 'null'],
    ['it is another version', JSON.stringify({ ...own(), version: 2 })],
    ['it has no feet', JSON.stringify({ version: 1, skater: {} })],
    ['it is absurdly large', `"${'x'.repeat(600_000)}"`],
  ])('falls back to the example when %s', (_, raw) => {
    expect(loadSession(raw)).toBe(EXAMPLE_SESSION)
  })

  it('drops unknown keys, enums and zones', () => {
    const s = sanitizeSession(
      JSON.parse(
        JSON.stringify({
          ...own(),
          evil: '<img src=x onerror=alert(1)>',
          skater: { boot: 'not-a-boot', lacing: 'heel-lock', sock: 'wool', toePush: 'maybe', extra: 1 },
          feet: {
            L: {
              answers: { arch: 'flat', bumps: ['bunion', 'claw', 'bunion'], stretched: ['met5', 'nowhere'], widthMm: '95' },
              frame: { frontMm: 0, rearMm: 0, foreAftMm: 0 },
              marks: [{ id: 'a', zone: 'nowhere', sensation: 'pressure', severity: 2, moments: [], onset: 'minutes' }],
            },
            R: {},
          },
        }),
      ),
    )!
    expect(s).not.toHaveProperty('evil')
    expect(s.skater.lacing).toBe('heel-lock')
    expect(s.skater).not.toHaveProperty('sock')
    expect(s.skater).not.toHaveProperty('toePush')
    expect(s.skater).not.toHaveProperty('extra')
    expect(s.feet.L.answers).toEqual({ bumps: ['bunion'], stretched: ['met5'] })
    expect(s.feet.L.marks).toEqual([])
    // A missing foot comes back empty, not broken.
    expect(s.feet.R).toEqual({ answers: {}, frame: { frontMm: 0, rearMm: 0, foreAftMm: 0 }, marks: [] })
  })

  it('ignores a __proto__ key instead of polluting objects', () => {
    const s = sanitizeSession(JSON.parse(`{"version":1,"feet":{"L":{},"R":{}},"__proto__":{"polluted":true},"skater":{"__proto__":{"polluted":true}}}`))!
    expect(({} as Record<string, unknown>).polluted).toBeUndefined()
    expect((s as unknown as Record<string, unknown>).polluted).toBeUndefined()
    expect((s.skater as Record<string, unknown>).polluted).toBeUndefined()
  })

  it('clamps numbers to what the controls allow and rejects non-numbers', () => {
    const s = sanitizeSession({
      ...own(),
      feet: {
        L: { answers: { lengthMm: 9999, widthMm: -5 }, frame: { frontMm: -40, rearMm: 1e9, foreAftMm: 0.123456 }, marks: [] },
        R: { answers: { lengthMm: Number.NaN }, frame: { frontMm: 'left', rearMm: null, foreAftMm: Infinity }, marks: [] },
      },
    })!
    expect(s.feet.L.answers).toEqual({ lengthMm: 340, widthMm: 70 })
    expect(s.feet.L.frame).toEqual({ frontMm: -12, rearMm: 6, foreAftMm: 0.1 })
    expect(s.feet.R.answers).toEqual({})
    expect(s.feet.R.frame).toEqual({ frontMm: 0, rearMm: 0, foreAftMm: 0 })
  })

  it('repairs marks: one per spot, safe ids, sensible defaults', () => {
    const s = sanitizeSession({
      ...own(),
      feet: {
        L: {
          answers: {},
          frame: {},
          marks: [
            { id: 'ok-1', zone: 'met5', sensation: 'burning', severity: 7, moments: ['corners', 'flying'], onset: 'late', where: 'above' },
            { id: 'dup', zone: 'met5', sensation: 'sharp', severity: 1, moments: [], onset: 'late' },
            { id: '"><script>', zone: 'heel-back', sensation: 'tickle', moments: 'all' },
            'garbage',
          ],
        },
        R: {},
      },
    })!
    expect(s.feet.L.marks).toEqual([
      { id: 'ok-1', zone: 'met5', sensation: 'burning', severity: 3, moments: ['corners'], onset: 'late', where: 'above' },
      { id: 'm1-heel-back', zone: 'heel-back', sensation: 'pressure', severity: 2, moments: [], onset: 'minutes' },
    ])
  })

  it('caps list and text sizes, keeping the newest log entries', () => {
    const many = Array.from({ length: 1000 }, (_, i) => ({
      at: new Date(Date.UTC(2026, 0, 1, 0, i)).toISOString(),
      side: 'R',
      actionId: `a${i}`,
      title: 'x'.repeat(5000),
    }))
    const s = sanitizeSession({ ...own(), log: many })!
    expect(s.log).toHaveLength(LIMITS.log)
    expect(s.log!.at(-1)!.actionId).toBe('a999')
    expect(s.log![0].title).toHaveLength(LIMITS.text)
  })

  it('drops malformed log entries', () => {
    const good = { at: '2026-11-01T10:00:00Z', side: 'L', actionId: 'a', title: 't' }
    const s = sanitizeSession({ ...own(), log: [{ ...good, at: 'yesterday' }, { ...good, side: 'X' }, { ...good, title: 42 }, good, 5] })!
    expect(s.log).toEqual([good])
  })

  it('keeps the skater consistent: urban skates never keep speed wheels', () => {
    const s = sanitizeSession({ ...own(), skater: { kind: 'urban', boot: 'eclipse', wheels: '3x125' } })!
    expect(s.skater.kind).toBe('urban')
    expect(s.skater.wheels).not.toBe('3x125')
  })
})
