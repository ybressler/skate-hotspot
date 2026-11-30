import { expect, test } from './fixtures'

/** Marking pain on the drawing: the most-used interaction, so the strictest contract. */
test.describe('marking spots', () => {
  test.beforeEach(async ({ app }) => {
    await app.open()
    await app.startFresh()
  })

  test('tapping a spot marks it; tapping it again removes it, with undo', async ({ app, page }) => {
    await app.spot('Big-toe joint').click()
    await expect(app.details('Big-toe joint')).toBeVisible()
    await expect(app.skate('Right')).toHaveAccessibleName('Right skate, 1 mark')

    await app.spot('Big-toe joint').click()
    await expect(app.details('Big-toe joint')).toBeHidden()
    await expect(app.skate('Right')).toHaveAccessibleName('Right skate, 0 marks')

    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(app.skate('Right')).toHaveAccessibleName('Right skate, 1 mark')
  })

  test('edited details survive closing, by Done, Escape or clicking empty space', async ({ app, page }) => {
    await app.spot('Arch').click()
    await app.detail('How bad', 'Have to stop').click()
    await page.getByRole('button', { name: 'Done' }).click()
    await expect(app.details('Arch')).toBeHidden()
    await expect(app.spot('Arch')).toHaveAccessibleName(/marked 3 of 3/)

    await app.spot('Arch').click()
    await expect(app.detail('How bad', 'Have to stop')).toBeChecked()
    await page.keyboard.press('Escape')
    await expect(app.details('Arch')).toBeHidden()

    await app.spot('Arch').click()
    await app.drawing().click({ position: { x: 6, y: 6 } })
    await expect(app.details('Arch')).toBeHidden()
    await expect(app.spot('Arch')).toHaveAccessibleName(/marked/)
  })

  test('the details never cover the drawing or sit at the bottom edge', async ({ app, page }) => {
    await app.spot('Big-toe joint').click()
    const details = app.details('Big-toe joint')
    await expect(details).toBeVisible()

    const drawing = (await app.drawing().boundingBox())!
    const panel = (await details.boundingBox())!
    expect(panel.y, 'details sit below the drawing').toBeGreaterThanOrEqual(drawing.y + drawing.height - 1)

    // The selected spot is still on screen and still the thing under the finger.
    const spot = app.spot('Big-toe joint')
    await expect(spot).toBeInViewport()
    const b = (await spot.boundingBox())!
    const hit = await page.evaluate(
      ([x, y]) => document.elementFromPoint(x, y)?.closest('button, [role="button"]')?.getAttribute('aria-label') ?? '',
      [b.x + b.width / 2, b.y + b.height / 2],
    )
    expect(hit).toMatch(/^Big-toe joint/)

    // The panel opens into view, not as a sliver at the bottom of the screen.
    const viewport = page.viewportSize()!
    expect(panel.y, 'details start well above the bottom edge').toBeLessThan(viewport.height - 120)
  })

  test('spots work from the keyboard', async ({ app, page }) => {
    await app.spot('Heel sides').focus()
    await page.keyboard.press('Enter')
    await expect(app.details('Heel sides')).toBeVisible()
    await app.spot('Heel sides').focus()
    await page.keyboard.press('Enter')
    await expect(app.details('Heel sides')).toBeHidden()
    await expect(app.skate('Right')).toHaveAccessibleName('Right skate, 0 marks')
  })
})
