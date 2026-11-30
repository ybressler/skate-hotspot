/**
 * Weak devices (and automated test browsers, which render WebGL in software) get a
 * lighter 3D setup: pixel ratio 1, no shadows, no antialiasing.
 */
export function lowPower(): boolean {
  if (typeof navigator === 'undefined') return false
  const nav = navigator as Navigator & { deviceMemory?: number }
  return nav.webdriver === true || (nav.hardwareConcurrency ?? 8) <= 2 || (nav.deviceMemory ?? 8) <= 2
}
