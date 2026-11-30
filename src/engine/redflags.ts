import type { Ctx } from './types'

/** Symptoms that call for a clinician before (or instead of) modifying the boot. */
export const RED_FLAGS: { test: (c: Ctx) => boolean; text: string }[] = [
  {
    test: (c) => c.marks.some((m) => (m.sensation === 'numb' || m.sensation === 'burning') && m.severity === 3),
    text: 'Severe numbness or burning: if it lasts more than a few minutes after you take the skate off, the skin turns white or blue, or you feel a click between the toes, see a doctor or podiatrist before more skating.',
  },
  {
    test: (c) =>
      c.marks.some(
        (m) => m.sensation === 'sharp' && m.severity >= 2 && ['met5-base', 'navicular', 'met5', 'met1'].includes(m.zone),
      ),
    text: 'Sharp pain on a bone that gets worse each session can be a stress injury. If one spot on the bone is tender to press off skates, get it checked before stretching the boot.',
  },
  {
    test: (c) => c.has('med-malleolus', 'lat-malleolus') && c.sev('med-malleolus', 'lat-malleolus') === 3,
    text: 'A soft, fluid-filled lump over the ankle bone is malleolar bursitis, common in skaters. If it is red and hot, see a doctor promptly, since it can be infected.',
  },
  {
    test: (c) => c.has('achilles') && c.sev('achilles') >= 2,
    text: 'Achilles pain that lasts 30 minutes or more after skating, or any swelling or lump in the tendon, needs a clinician. Stop skating at once after a sudden pop.',
  },
  {
    test: (c) => c.has('toe-tips') && c.sev('toe-tips') === 3,
    text: 'A painful black toenail covering more than half the nail can be drained by a clinician within about 48 hours. A dark nail with no knock or pressure behind it should be seen by a doctor.',
  },
  {
    test: (c) => c.has('instep') && c.at('instep').some((m) => m.sensation === 'numb' || m.sensation === 'burning'),
    text: 'Burning or numbness that spreads into the web between the big and 2nd toe and continues after unlacing points to the deep peroneal nerve. If it persists for days, see a clinician.',
  },
]
