import AxeBuilder from '@axe-core/playwright'
import type { Page } from '@playwright/test'
import { expect, test } from './fixtures'

/**
 * Accessibility contract: no WCAG 2.1 A/AA violations that axe can detect, in every
 * section, in light and dark, on desktop and phone. The WebGL canvases are excluded
 * (axe can't read pixels drawn by WebGL); everything on top of them is checked.
 */
const TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa']

/**
 * Known exceptions (rule: color-contrast), kept as small as possible. Each is a small label
 * in src/motion/motion.css coloured --text-3 or --heat-3, just under 4.5:1; the fix is to use
 * --text-2 / --danger there. Remove an entry as soon as its fix lands.
 */
const KNOWN: Record<string, string[]> = {}

/** Scans the page as it stands, in light and then dark (the theme is pure CSS, so no reload). */
async function audit(page: Page, where: string) {
  for (const colorScheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme })
    let builder = new AxeBuilder({ page }).withTags(TAGS).exclude('canvas')
    for (const sel of KNOWN[where] ?? []) builder = builder.exclude(sel)
    const { violations } = await builder.analyze()
    const summary = violations.map((v) => `${v.id} (${v.nodes.length}): ${v.nodes.map((n) => n.target.join(' ')).slice(0, 3).join(' | ')}`)
    expect(summary, `axe violations in ${where}, ${colorScheme}`).toEqual([])
  }
}

test('fit bench: 3D view with a spot selected, details, and fix plan', async ({ app, page }) => {
  test.slow() // 3D in a software renderer
  await app.open()
  await expect(app.drawing().locator('canvas')).toBeVisible({ timeout: 30_000 })
  await app.spot('Big-toe joint').click()
  await expect(app.details('Big-toe joint')).toBeVisible()
  await audit(page, 'bench (3D, details open)')
  await app.step('Details')
  await audit(page, 'details step')
  await app.step('Fix plan')
  await audit(page, 'fix plan')
})

test('fit bench: 3D pin mode, then a pin with its details open', async ({ app, page }) => {
  test.slow() // 3D in a software renderer
  await app.open()
  await expect(app.drawing().locator('canvas')).toBeVisible({ timeout: 30_000 })
  await app.pinToggle().click()
  await expect(app.pinAim()).toHaveAccessibleName(/near/, { timeout: 30_000 })
  await audit(page, 'bench (3D, pin mode)')
  await page.keyboard.press('Enter')
  await expect(page.getByRole('region', { name: /^Pin near .+ details$/ })).toBeVisible()
  await audit(page, 'bench (3D, pin details open)')
})

test('fit bench: drawing view with a spot selected', async ({ app, page }) => {
  await app.open()
  await page.getByRole('radio', { name: 'Drawing' }).click()
  await app.spot('Big-toe joint').click()
  await expect(app.details('Big-toe joint')).toBeVisible()
  await audit(page, 'bench (drawing, details open)')
})

test('motion lab', async ({ app, page }) => {
  test.slow() // 3D in a software renderer
  await app.open('#motion')
  await expect(page.getByRole('heading', { name: 'Form', exact: true })).toBeVisible({ timeout: 30_000 })
  await audit(page, 'motion lab')
})

test('contribute', async ({ app, page }) => {
  await app.open('#contribute')
  await expect(page.getByRole('heading', { name: /Share where it hurts/ })).toBeVisible()
  await audit(page, 'contribute')
})
