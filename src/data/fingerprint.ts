import { THRESHOLD, buildContext } from '../engine/engine'
import { HYPOTHESES } from '../engine/knowledge'
import { blankSession } from '../state/examples'

/**
 * A short, deterministic fingerprint of the knowledge base: hypothesis ids,
 * priorities, rule weights and the inputs they read, action stages and the
 * score thresholds. Wording changes don't move it; anything that can change a
 * diagnosis does. Stored with each submission so collected data can be tied to
 * the rules that produced it.
 */
export function knowledgeFingerprint(): string {
  if (cached) return cached
  const ctx = buildContext(blankSession(), 'R')
  const parts = [...HYPOTHESES]
    .sort((a, b) => a.id.localeCompare(b.id))
    .map((h) => {
      const rules = h.rules
        .map((r) => `${r.weight}:${r.ask === undefined ? '' : Array.isArray(r.ask) ? r.ask.join('+') : r.ask}`)
        .join(',')
      let stages = ''
      try {
        stages = h
          .actions(ctx, 0)
          .map((a) => `${a.id.split(':')[0]}@${a.stage}`)
          .join(',')
      } catch {
        stages = '?'
      }
      return `${h.id}|${h.category}|${h.priority}|${h.opposes ?? ''}|${rules}|${stages}`
    })
  parts.push(`t:${THRESHOLD.strong},${THRESHOLD.likely},${THRESHOLD.possible}`)
  cached = `kb-${fnv1a(parts.join('\n'))}`
  return cached
}

let cached: string | undefined

/** 32-bit FNV-1a, hex. Plenty for telling rule versions apart. */
export function fnv1a(text: string): string {
  let h = 0x811c9dc5
  for (let i = 0; i < text.length; i++) {
    h ^= text.charCodeAt(i)
    h = Math.imul(h, 0x01000193) >>> 0
  }
  return h.toString(16).padStart(8, '0')
}
