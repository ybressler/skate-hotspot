import { ECLIPSE, type WheelSetup } from './bont'
import type { FramePosition, SkaterAnswers } from './types'

/**
 * Physical layout of the frame under the boot, in anatomical mm (u from the heel,
 * v + = lateral). Used by the drawing.
 */
export interface SkateLayout {
  mount: 165 | 195
  setup: WheelSetup
  /** Mount bolt positions along the boot, mm from the heel. */
  rearMountU: number
  frontMountU: number
  /** Frame body extent along u. */
  frameStartU: number
  frameEndU: number
  /** Rolling extent including wheel overhang. */
  runStartU: number
  runEndU: number
  wheels: { u: number; d: number }[]
}

export const DEFAULT_SETUP: WheelSetup = '4x100'

export function skateLayout(skater: SkaterAnswers, bootLengthMm: number, frame: FramePosition): SkateLayout {
  const mount = ECLIPSE.mountFor(skater.bootSize)
  const setup = skater.wheels ?? DEFAULT_SETUP
  const { count, d } = ECLIPSE.wheelSetups[setup]

  // Mounts sit either side of the boot's midfoot.
  const mid = bootLengthMm * 0.455
  const rearMountU = Math.max(22, mid - mount / 2)
  const frontMountU = rearMountU + mount

  // Frame centred between the mounts, shifted by any fore/aft slot adjustment.
  const centre = (rearMountU + frontMountU) / 2 + frame.foreAftMm
  const pitch = d + 3
  const wheels = Array.from({ length: count }, (_, i) => ({
    u: centre + (i - (count - 1) / 2) * pitch,
    d,
  }))
  const first = wheels[0].u
  const last = wheels[wheels.length - 1].u
  return {
    mount,
    setup,
    rearMountU,
    frontMountU,
    frameStartU: first - 14,
    frameEndU: last + 14,
    runStartU: first - d / 2,
    runEndU: last + d / 2,
    wheels,
  }
}
