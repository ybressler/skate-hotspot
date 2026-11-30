import type { KeyboardEvent } from 'react'

/**
 * Keyboard support for chip radio groups (WAI-ARIA radio pattern): the group is one
 * Tab stop, and arrow keys, Home and End move to and select another option.
 */
export function radioTabIndex(checked: boolean, index: number, anyChecked: boolean): number {
  return checked || (!anyChecked && index === 0) ? 0 : -1
}

const NEXT = new Set(['ArrowRight', 'ArrowDown'])
const PREV = new Set(['ArrowLeft', 'ArrowUp'])

export function onRadioGroupKeyDown(e: KeyboardEvent<HTMLElement>) {
  if (!NEXT.has(e.key) && !PREV.has(e.key) && e.key !== 'Home' && e.key !== 'End') return
  const radios = Array.from(e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]'))
  if (!radios.length) return
  const i = radios.indexOf(document.activeElement as HTMLElement)
  const n = radios.length
  const j = e.key === 'Home' ? 0 : e.key === 'End' ? n - 1 : NEXT.has(e.key) ? (i + 1 + n) % n : (i - 1 + n) % n
  e.preventDefault()
  radios[j].focus()
  // Selecting follows focus, as native radio buttons do (unless it is already selected).
  if (radios[j].getAttribute('aria-checked') !== 'true') radios[j].click()
}
