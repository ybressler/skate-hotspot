import { expect, test } from './fixtures'

/** Keyboard-only use: reach a spot, describe it, close the details, land back on the spot. */
test('a spot can be marked and described with the keyboard alone', async ({ app, page }) => {
  await app.open()
  await app.startFresh()
  // Wait for the 3D skate: until then a 2D stand-in is shown, and its spots go away when 3D arrives.
  await expect(app.drawing().locator('canvas')).toBeVisible({ timeout: 30_000 })

  // Start from the view tabs and Tab forward to the big-toe joint.
  await page.getByRole('tab', { name: /^Top/ }).focus()
  let reached = false
  for (let i = 0; i < 40 && !reached; i++) {
    await page.keyboard.press('Tab')
    reached = (await page.evaluate(() => document.activeElement?.getAttribute('aria-label') ?? '')).startsWith('Big-toe joint')
  }
  expect(reached, 'Tab reaches the big-toe joint spot').toBe(true)

  await page.keyboard.press('Enter')
  const details = app.details('Big-toe joint')
  await expect(details).toBeVisible()
  // Focus moves into the details, on the selected sensation.
  await expect(app.detail('Feels like', 'Pressure')).toBeFocused()

  // Each radio group is one Tab stop; arrows change the selection.
  await page.keyboard.press('Tab')
  await expect(app.detail('How bad', 'Distracting')).toBeFocused()
  await page.keyboard.press('ArrowRight')
  await expect(app.detail('How bad', 'Have to stop')).toBeChecked()

  // Escape closes and returns focus to the spot, which now reports the new severity.
  await page.keyboard.press('Escape')
  await expect(details).toBeHidden()
  await expect(app.spot('Big-toe joint')).toBeFocused()
  await expect(app.spot('Big-toe joint')).toHaveAccessibleName(/marked 3 of 3/)
})

test('every Tab stop on the bench is visible and shows a focus ring', async ({ app, page }) => {
  await app.open()
  await page.getByRole('radio', { name: 'Drawing' }).click()
  await app.spot('Big-toe joint').click()
  await page.locator('body').focus()

  const seen = new Set<string>()
  const missing: string[] = []
  for (let i = 0; i < 150; i++) {
    await page.keyboard.press('Tab')
    const stop = await page.evaluate(() => {
      const el = document.activeElement as HTMLElement | null
      if (!el || el === document.body) return null
      const cs = getComputedStyle(el)
      const box = el.getBoundingClientRect()
      const name = `${el.tagName.toLowerCase()} "${(el.getAttribute('aria-label') ?? el.textContent ?? '').trim().slice(0, 40)}"`
      // Drawing spots draw their own ring inside the SVG instead of an outline.
      const ring = el.classList.contains('dw-zone') || (cs.outlineStyle !== 'none' && parseFloat(cs.outlineWidth) >= 2)
      return { key: `${name}@${Math.round(box.x)},${Math.round(box.y)}`, name, ring, visible: box.width > 0 && box.height > 0 }
    })
    if (!stop || seen.has(stop.key)) break
    seen.add(stop.key)
    if (!stop.ring || !stop.visible) missing.push(stop.name)
  }
  // Phones show one step at a time, so there are fewer stops.
  expect(seen.size).toBeGreaterThan(app.phone ? 10 : 20)
  expect(missing, 'Tab stops without a visible focus ring').toEqual([])
})

// Enable once App.tsx renders <SkipLink target="content" /> first and gives the current section id="content".
test.fixme('the first Tab offers a skip link that jumps past the header', async ({ app, page }) => {
  await app.open()
  await page.keyboard.press('Tab')
  const skip = page.getByRole('link', { name: 'Skip to content' })
  await expect(skip).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(page.locator('#content')).toBeFocused()
})
