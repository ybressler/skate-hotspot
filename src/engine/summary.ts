import type { SessionState } from '../domain/types'
import { ZONE_BY_ID } from '../domain/zones'
import { STAGE_LABEL, type Diagnosis } from './types'

/** Plain-text summary for sharing with a coach or fitter. */
export function summaryText(session: SessionState, dxs: Diagnosis[]): string {
  const lines: string[] = ['Skate Hotspot fit summary (Bont Eclipse)']
  if (session.skater.bootSize) lines.push(`Boot size ${session.skater.bootSize}`)
  for (const dx of dxs) {
    const foot = session.feet[dx.side]
    lines.push('', `${dx.side === 'R' ? 'RIGHT' : 'LEFT'} SKATE`)
    if (!foot.marks.length) {
      lines.push('  No pain marked.')
      continue
    }
    lines.push(
      '  Marked: ' +
        foot.marks.map((m) => `${ZONE_BY_ID[m.zone].name} (${m.sensation}, ${m.severity}/3${m.moments.length ? `, ${m.moments.join('/')}` : ''})`).join('; '),
    )
    lines.push(`  Frame: front ${fmt(foot.frame.frontMm)}, rear ${fmt(foot.frame.rearMm)} from Bont baseline`)
    for (const f of dx.reported.slice(0, 4)) lines.push(`  - ${f.hyp.title} [${f.confidence}, score ${f.score}]`)
    if (dx.next) lines.push(`  Next change (${STAGE_LABEL[dx.next.action.stage]}): ${dx.next.action.title}`)
    for (const r of dx.redFlags) lines.push(`  ! ${r}`)
  }
  return lines.join('\n')
}

function fmt(mm: number) {
  return Math.abs(mm) < 0.05 ? '0' : `${Math.abs(mm).toFixed(1)} mm ${mm < 0 ? 'in' : 'out'}`
}
