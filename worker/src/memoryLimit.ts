/**
 * A backstop for the Rate Limiting binding, whose counts are approximate and
 * eventually consistent. Counts requests per key in this Worker instance's memory
 * for one window, so nothing about the visitor is stored anywhere. Keys are
 * already hashed by the handler.
 */
export function memoryLimiter(limits: Record<'read' | 'write', number>, windowMs = 60_000, maxKeys = 10_000) {
  const hits = new Map<string, number[]>()
  return (kind: 'read' | 'write', key: string, now = Date.now()): boolean => {
    const k = `${kind}:${key}`
    const recent = (hits.get(k) ?? []).filter((t) => now - t < windowMs)
    hits.delete(k)
    if (recent.length >= limits[kind]) {
      hits.set(k, recent)
      return false
    }
    recent.push(now)
    hits.set(k, recent)
    // Oldest-touched keys go first, so memory stays bounded under a flood of new keys.
    if (hits.size > maxKeys) hits.delete(hits.keys().next().value as string)
    return true
  }
}
