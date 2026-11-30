import { describe, expect, it, vi } from 'vitest'
import { EXAMPLE_SESSION } from '../state/examples'
import { buildSubmission } from './build'
import type { Submission } from './schema'
import { collectBase, connectHttp } from './stores/http'
import { createLocalStore, type StorageLike } from './stores/local'

const submission = (): Submission =>
  buildSubmission(EXAMPLE_SESSION, {
    causes: ['frame'],
    outcomes: {},
    consent: { shareAnonymously: true, ageOver16: true, notMedical: true },
    now: new Date('2026-11-15T12:00:00Z'),
  })

const json = (body: unknown, init: ResponseInit = {}) =>
  new Response(JSON.stringify(body), { status: 200, headers: { 'content-type': 'application/json' }, ...init })

describe('collection endpoint address', () => {
  it.each([
    ['https://collect.example.com/api/', 'https://collect.example.com/api'],
    ['https://collect.example.com', 'https://collect.example.com'],
    ['http://localhost:8787', 'http://localhost:8787'],
  ])('accepts %s', (raw, base) => expect(collectBase(raw)).toBe(base))

  it.each([undefined, '', 'collect.example.com', 'http://collect.example.com', 'javascript:alert(1)', 'https://user:pw@collect.example.com', 'https://c.example.com/?k=1', 'https://c.example.com/#x', 'http://localhost.evil.com'])(
    'refuses %s',
    (raw) => expect(collectBase(raw)).toBeNull(),
  )
})

describe('HTTP store', () => {
  it('sends no cookies or referrer, never follows redirects and has a timeout', async () => {
    const fetchImpl = vi.fn(async () => json({ id: 'abc_123' }))
    const store = connectHttp('https://collect.example.com', fetchImpl)!
    await expect(store.submit(submission())).resolves.toEqual({ id: 'abc_123' })
    const [url, init] = fetchImpl.mock.calls[0] as unknown as [string, RequestInit]
    expect(url).toBe('https://collect.example.com/submissions')
    expect(init).toMatchObject({ method: 'POST', credentials: 'omit', referrerPolicy: 'no-referrer', redirect: 'error', cache: 'no-store' })
    expect(init.signal).toBeInstanceOf(AbortSignal)
  })

  it.each([
    ['an odd id', json({ id: '../../admin' })],
    ['no id', json({})],
    ['HTML', new Response('<html>', { status: 200, headers: { 'content-type': 'text/html' } })],
    ['broken JSON', new Response('{', { status: 200, headers: { 'content-type': 'application/json' } })],
  ])('rejects a reply with %s', async (_, reply) => {
    const store = connectHttp('https://collect.example.com', async () => reply)!
    await expect(store.submit(submission())).rejects.toMatchObject({ code: 'bad_response' })
  })

  it('maps network failures and refusals to plain errors', async () => {
    const down = connectHttp('https://collect.example.com', async () => Promise.reject(new TypeError('Failed to fetch')))!
    await expect(down.mine()).rejects.toMatchObject({ code: 'unavailable' })
    const busy = connectHttp('https://collect.example.com', async () => new Response('', { status: 429 }))!
    await expect(busy.mine()).rejects.toMatchObject({ code: 'resource_exhausted' })
  })

  it('keeps only valid, unique entries from the server', async () => {
    const good = submission()
    const store = connectHttp('https://collect.example.com', async () =>
      json({ entries: [{ id: 'a', submission: good }, { id: 'a', submission: good }, { id: 'b', submission: { junk: true } }, { id: '<x>', submission: good }, null] }),
    )!
    const mine = await store.mine()
    expect(mine.map((e) => e.id)).toEqual(['a'])
  })

  it('validates outcomes before sending them, and refuses ids it never issued', async () => {
    const calls: string[] = []
    const store = connectHttp('https://collect.example.com', async (input, init) => {
      calls.push(`${init?.method ?? 'GET'} ${String(input)}`)
      return init?.method === 'PUT' ? new Response(null, { status: 204 }) : json({ entries: [{ id: 'a', submission: submission() }] })
    })!
    await expect(store.setOutcomes('a', [{ actionId: 'x', side: 'L', result: 'nonsense' } as never])).rejects.toMatchObject({ code: 'invalid' })
    await expect(store.remove('../other')).rejects.toMatchObject({ code: 'not_found' })
    expect(calls.filter((c) => !c.startsWith('GET'))).toEqual([])
  })
})

describe('local store', () => {
  it('validates outcomes like any other write', async () => {
    const data = new Map<string, string>()
    const storage: StorageLike = { getItem: (k) => data.get(k) ?? null, setItem: (k, v) => void data.set(k, v), removeItem: (k) => void data.delete(k) }
    const store = createLocalStore(storage)
    const { id } = await store.submit(submission())
    await expect(store.setOutcomes(id, [{ actionId: 'x', side: 'Q', result: 'better' } as never])).rejects.toMatchObject({ code: 'invalid' })
    expect((await store.mine())[0].submission.outcomes).toEqual([])
  })
})
