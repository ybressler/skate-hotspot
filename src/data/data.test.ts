import { describe, expect, it } from 'vitest'
import type { SessionState } from '../domain/types'
import { EXAMPLE_SESSION, blankSession } from '../state/examples'
import { aggregate } from './aggregate'
import { buildSubmission } from './build'
import type { RuntimeDb, RuntimeDocSnapshot } from './claude-runtime'
import { fnv1a, knowledgeFingerprint } from './fingerprint'
import { outcomeKey, type ContributionInput, type StoredSubmission, type Submission } from './schema'
import { createArtifactStore } from './stores/artifactDb'
import { createLocalStore, type StorageLike } from './stores/local'
import { scrubNote, validateSubmission } from './validate'

const NOW = new Date('2026-11-29T15:30:00Z')
const CONSENT = { shareAnonymously: true, ageOver16: true, notMedical: true }

function input(over: Partial<ContributionInput> = {}): ContributionInput {
  return { causes: ['frame'], outcomes: {}, consent: CONSENT, now: NOW, ...over }
}

function valid(s: Submission): Submission {
  const r = validateSubmission(s)
  if (!r.ok) throw new Error(r.errors.join('\n'))
  return r.value
}

describe('buildSubmission', () => {
  it('is deterministic for the same session, input and month', () => {
    const a = buildSubmission(EXAMPLE_SESSION, input())
    const b = buildSubmission(structuredClone(EXAMPLE_SESSION), input())
    expect(a).toEqual(b)
  })

  it('keeps only the month and rounds measurements', () => {
    const s = structuredClone(EXAMPLE_SESSION)
    s.feet.R.answers.lengthMm = 263
    s.feet.R.answers.widthMm = 103
    s.feet.R.frame.frontMm = 1.3
    const sub = buildSubmission(s, input())
    expect(sub.createdMonth).toBe('2026-11')
    expect(sub.feet.R.lengthMm).toBe(265)
    expect(sub.feet.R.widthMm).toBe(104)
    expect(sub.feet.R.frame.frontMm).toBe(1.5)
    expect(JSON.stringify(sub)).not.toMatch(/2026-11-29|15:30/)
  })

  it('carries the diagnosis and only the fields the schema lists', () => {
    const sub = valid(buildSubmission(EXAMPLE_SESSION, input()))
    expect(sub.feet.R.diagnosis.topFindings[0].id).toBe('frame-lateral')
    expect(sub.feet.R.diagnosis.nextActionId).toBe('frame-medial')
    expect(Object.keys(sub).sort()).toEqual(
      ['appVersion', 'boot', 'consent', 'createdMonth', 'feet', 'knowledgeVersion', 'outcomes', 'schemaVersion', 'skater', 'why'].sort(),
    )
    // Mark ids are internal to the app and never leave it.
    expect(JSON.stringify(sub)).not.toContain('"id":"ex1"')
  })

  it('builds outcomes only for answered change-log entries', () => {
    const s: SessionState = structuredClone(EXAMPLE_SESSION)
    s.log = [
      { at: '2026-10-03T10:00:00.000Z', side: 'R', actionId: 'frame-medial', title: 'Shift the frame toward the big toe' },
      { at: '2026-11-01T10:00:00.000Z', side: 'L', actionId: 'donut:met5', title: 'Put a donut pad around the little-toe joint' },
    ]
    const sub = buildSubmission(s, input({ outcomes: { [outcomeKey(s.log[0])]: 'helped' } }))
    expect(sub.outcomes).toEqual([
      { actionId: 'frame-medial', title: 'Shift the frame toward the big toe', side: 'R', result: 'helped', month: '2026-10' },
    ])
  })

  it('scrubs and caps the note', () => {
    const sub = buildSubmission(EXAMPLE_SESSION, input({ note: 'Email me at skater@example.com ' + 'x'.repeat(600) }))
    expect(sub.why.note).not.toContain('@example.com')
    expect(sub.why.note!.length).toBeLessThanOrEqual(500)
  })
})

describe('validateSubmission', () => {
  const good = () => buildSubmission(EXAMPLE_SESSION, input())

  it('accepts a built submission', () => {
    expect(validateSubmission(good()).ok).toBe(true)
  })

  it('rejects unknown enum values with readable messages', () => {
    const s = good() as unknown as { feet: { R: { marks: { zone: string }[] } } }
    s.feet.R.marks[0].zone = 'kneecap'
    const r = validateSubmission(s)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors[0]).toContain('feet.R.marks[0].zone')
  })

  it('rejects a note over 500 characters and missing consent', () => {
    const s = good()
    s.why.note = 'x'.repeat(501)
    s.consent.ageOver16 = false
    const r = validateSubmission(s)
    expect(r.ok).toBe(false)
    if (!r.ok) {
      expect(r.errors.join(' ')).toContain('why.note')
      expect(r.errors.join(' ')).toContain('consent.ageOver16')
    }
  })

  it('rejects a submission with no marks', () => {
    const r = validateSubmission(buildSubmission(blankSession(), input()))
    expect(r.ok).toBe(false)
  })

  const withPin = (pin: Record<string, unknown>) => {
    const sess = structuredClone(EXAMPLE_SESSION)
    sess.feet.R.marks.push({ id: 'pin1', zone: 'heel-back', sensation: 'sharp', severity: 3, moments: [], onset: 'late', pin: { u: 0.012, v: -0.046, h: 41.6, view: 'rear' } })
    const sub = buildSubmission(sess, input())
    const marks = sub.feet.R.marks as unknown as Record<string, unknown>[]
    marks[marks.length - 1].pin = { ...(marks[marks.length - 1].pin as object), ...pin }
    return sub
  }

  it('shares a pin rounded to 0.01 of the foot and 1 mm, and accepts it', () => {
    const sub = withPin({})
    expect(sub.feet.R.marks.at(-1)).toMatchObject({ zone: 'heel-back', pin: { u: 0.01, v: -0.05, h: 42, view: 'rear' } })
    expect(validateSubmission(sub)).toEqual({ ok: true, value: sub })
  })

  it.each([
    ['an unknown view', { view: 'front' }, 'pin.view'],
    ['a position off the boot', { h: 400 }, 'pin.h'],
    ['a coordinate that is not a number', { u: '0.5' }, 'pin.u'],
  ])('refuses a pin with %s', (_, pin, path) => {
    const r = validateSubmission(withPin(pin))
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors.join(' ')).toContain(path)
  })

  it('rounds a pin finer than the app shares and drops its unknown keys (so the server refuses both)', () => {
    const r = validateSubmission(withPin({ u: 0.0123, label: 'my heel' }))
    expect(r.ok).toBe(true)
    if (r.ok) expect(r.value.feet.R.marks.at(-1)!.pin).toEqual({ u: 0.01, v: -0.05, h: 42, view: 'rear' })
  })

  it('refuses more than six pins on a skate', () => {
    const sub = withPin({})
    const pin = sub.feet.R.marks.at(-1)!
    sub.feet.R.marks.push(...Array.from({ length: 6 }, () => structuredClone(pin)))
    const r = validateSubmission(sub)
    expect(r.ok).toBe(false)
    if (!r.ok) expect(r.errors.join(' ')).toContain('more than 6 pins')
  })

  it('drops unknown keys anywhere', () => {
    const s = good() as unknown as Record<string, unknown> & { feet: { L: Record<string, unknown> } }
    s.name = 'Jo Skater'
    s.feet.L.email = 'jo@example.com'
    const r = validateSubmission(s)
    expect(r.ok).toBe(true)
    if (r.ok) expect(JSON.stringify(r.value)).not.toMatch(/Jo Skater|jo@example/)
  })
})

describe('scrubNote', () => {
  it('removes emails, links, handles and phone numbers but keeps measurements', () => {
    const { text, removed } = scrubNote(
      'Size 265, width 104 mm. Mail jo@example.com or see https://x.co/abc, @joskates, call +1 (555) 123-4567.',
    )
    expect(text).toContain('265')
    expect(text).toContain('104 mm')
    expect(text).not.toMatch(/example\.com|x\.co|joskates|555/)
    expect(removed).toBe(4)
  })
})

describe('aggregate', () => {
  it('counts marks per zone, leading findings, causes and outcomes', () => {
    const s: SessionState = structuredClone(EXAMPLE_SESSION)
    s.log = [{ at: '2026-10-03T10:00:00.000Z', side: 'R', actionId: 'frame-medial', title: 'Shift the frame' }]
    const one = valid(buildSubmission(s, input({ outcomes: { [outcomeKey(s.log[0])]: 'helped' } })))
    const two = valid(buildSubmission(EXAMPLE_SESSION, input({ causes: ['technique', 'frame'] })))
    const agg = aggregate([
      { id: 's_a', submission: one },
      { id: 's_b', submission: two },
    ])
    expect(agg.count).toBe(2)
    expect(agg.marks).toEqual({ L: 2, R: 4, total: 6, pins: 0 })
    expect(agg.zones['cuff-outer'].count).toBe(2)
    expect(agg.zones['cuff-outer'].bySeverity).toEqual([0, 2, 0])
    expect(agg.zoneRanking[0].count).toBe(2)
    expect(agg.leadingFindings.find((f) => f.id === 'frame-lateral')?.count).toBe(2)
    expect(agg.causes.frame).toBe(2)
    expect(agg.causes.technique).toBe(1)
    expect(agg.outcomes['frame-medial'].helped).toBe(1)
    expect(agg.sizes).toEqual([{ size: 265, count: 2 }])
  })
})

describe('knowledge fingerprint', () => {
  it('is stable and well-formed', () => {
    expect(knowledgeFingerprint()).toMatch(/^kb-[0-9a-f]{8}$/)
    expect(knowledgeFingerprint()).toBe(knowledgeFingerprint())
    expect(fnv1a('a')).not.toBe(fnv1a('b'))
  })
})

describe('stores', () => {
  const sub = () => buildSubmission(EXAMPLE_SESSION, input())

  it('local store round-trips submit, outcomes and delete', async () => {
    const mem = new Map<string, string>()
    const storage: StorageLike = {
      getItem: (k) => mem.get(k) ?? null,
      setItem: (k, v) => void mem.set(k, v),
      removeItem: (k) => void mem.delete(k),
    }
    const store = createLocalStore(storage)
    const { id } = await store.submit(sub())
    expect((await store.mine()).map((e) => e.id)).toEqual([id])
    await store.setOutcomes(id, [{ actionId: 'frame-medial', title: 'Shift', side: 'R', result: 'partly', month: '2026-11' }])
    expect((await store.mine())[0].submission.outcomes[0].result).toBe('partly')
    await store.remove(id)
    expect(await store.mine()).toEqual([])
    expect(mem.size).toBe(0)
  })

  it('artifact store keeps one document per contributor and lets the owner read all', async () => {
    const db = fakeDb()
    const alice = createArtifactStore({ db, uid: 'u_alice', canReadAll: false, canWrite: true })
    const bob = createArtifactStore({ db, uid: 'u_bob', canReadAll: false, canWrite: null })
    const owner = createArtifactStore({ db, uid: 'u_owner', canReadAll: true, canWrite: true })
    await alice.submit(sub())
    await alice.submit(sub())
    await bob.submit(sub())
    expect(db.docs.size).toBe(2)
    expect((db.docs.get('submissions/u_alice')!.entries as StoredSubmission[]).length).toBe(2)
    expect(alice.all).toBeUndefined()
    expect((await owner.all!()).length).toBe(3)
    const [first] = await alice.mine()
    await alice.remove(first.id)
    expect((await alice.mine()).length).toBe(1)
  })

  it('artifact store explains view-only access instead of failing silently', async () => {
    const viewer = createArtifactStore({ db: fakeDb(), uid: 'u_v', canReadAll: false, canWrite: false })
    expect(viewer.readOnlyReason).toMatch(/Contributor access/)
    await expect(viewer.submit(sub())).rejects.toThrow(/Contributor access/)
  })

  it('artifact store maps a refused write to the view-only message', async () => {
    const db = fakeDb({ refuseWrites: true })
    const store = createArtifactStore({ db, uid: 'u_x', canReadAll: false, canWrite: null })
    await expect(store.submit(sub())).rejects.toThrow(/view-only/)
    expect(store.readOnlyReason).toMatch(/view-only/)
  })
})

/** In-memory stand-in for the runtime db with the paths this app uses. */
function fakeDb(opts: { refuseWrites?: boolean } = {}): RuntimeDb & { docs: Map<string, Record<string, unknown>> } {
  const docs = new Map<string, Record<string, unknown>>()
  const snap = (path: string): RuntimeDocSnapshot => {
    const body = docs.get(path)
    return { id: path.split('/').pop()!, exists: !!body, data: () => (body ? structuredClone(body) : undefined) }
  }
  const doc = (path: string) => ({
    id: path.split('/').pop()!,
    path,
    get: async () => snap(path),
    set: async (data: Record<string, unknown>) => {
      if (opts.refuseWrites) throw { code: 'invalid_argument', message: 'below minimum level' }
      docs.set(path, structuredClone(data))
    },
    delete: async () => void docs.delete(path),
  })
  return {
    docs,
    doc,
    collection: (path: string) => ({
      path,
      doc: (id?: string) => doc(`${path}/${id ?? 'auto'}`),
      get: async () => {
        const matched = [...docs.keys()].filter((k) => k.startsWith(path + '/') && k.split('/').length === path.split('/').length + 1)
        return { docs: matched.map(snap), size: matched.length, empty: matched.length === 0 }
      },
    }),
  }
}
