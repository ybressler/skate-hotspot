import { describe, expect, it } from 'vitest'
import { memoryLimiter } from './memoryLimit'

describe('in-memory rate limit backstop', () => {
  it('allows the limit per window, then refuses until the window passes', () => {
    const allow = memoryLimiter({ write: 3, read: 10 }, 60_000)
    const t = 1_000_000
    expect([0, 1, 2, 3].map((i) => allow('write', 'k', t + i))).toEqual([true, true, true, false])
    expect(allow('read', 'k', t + 5)).toBe(true)
    expect(allow('write', 'other', t + 5)).toBe(true)
    expect(allow('write', 'k', t + 59_999)).toBe(false)
    expect(allow('write', 'k', t + 60_001)).toBe(true)
  })

  it('keeps memory bounded', () => {
    const allow = memoryLimiter({ write: 1, read: 1 }, 60_000, 2)
    allow('write', 'a', 0)
    allow('write', 'b', 1)
    allow('write', 'c', 2)
    // "a" was evicted, so it starts fresh; "c" is still counted.
    expect(allow('write', 'a', 3)).toBe(true)
    expect(allow('write', 'c', 4)).toBe(false)
  })
})
