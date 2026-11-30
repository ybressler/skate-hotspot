import { expect, test } from './fixtures'

/**
 * Pins: pain anywhere on the 3D boot, not only on the spots. A pin is named after the spot
 * nearest to it and the fix plan reads it as that spot; otherwise it behaves like a marked spot.
 */
test.describe('pins', () => {
  test.slow() // 3D in a software renderer

  test.beforeEach(async ({ app }) => {
    await app.open()
    await app.startFresh()
    await expect(app.drawing().locator('canvas')).toBeVisible({ timeout: 30_000 })
  })

  test('a tap drops a pin named after the nearest spot; it counts as that spot, survives a reload, and can be removed and undone', async ({ app, page }) => {
    // From behind, as when the heel hurts.
    await app.view('Rear')
    const spot = await app.dropPin()
    await expect(app.skate('Right')).toHaveAccessibleName('Right skate, 1 mark')
    await app.detail('How bad', 'Have to stop').click()
    await page.getByRole('button', { name: 'Done' }).click()
    await expect(app.pin(spot)).toHaveAccessibleName(`Pin near ${spot}, marked 3 of 3`)
    await expect(app.pinToggle()).toHaveAttribute('aria-pressed', 'false')

    // The plan reads the pin exactly as it reads the spot itself.
    await app.step('Fix plan')
    const withPin = await app.plan().textContent()
    await app.step('Mark')

    await page.reload()
    await expect(app.drawing().locator('canvas')).toBeVisible({ timeout: 30_000 })
    await app.view('Rear')
    await expect(app.pin(spot)).toHaveAccessibleName(/marked 3 of 3/)

    // Tap to select, tap again to remove, Undo brings it back.
    await app.pin(spot).click()
    await expect(app.details(`Pin near ${spot}`)).toBeVisible()
    await app.pin(spot).click()
    await expect(app.details(`Pin near ${spot}`)).toBeHidden()
    await expect(app.skate('Right')).toHaveAccessibleName('Right skate, 0 marks')
    await page.getByRole('button', { name: 'Undo' }).click()
    await expect(app.skate('Right')).toHaveAccessibleName('Right skate, 1 mark')
    await expect(app.pin(spot)).toBeVisible()

    // The same spot marked by itself gives the same plan.
    await app.pin(spot).click()
    await page.getByRole('button', { name: 'Remove mark' }).click()
    await app.spot(spot).click()
    await app.detail('How bad', 'Have to stop').click()
    await app.step('Fix plan')
    await expect(app.plan()).toHaveText(withPin!)
  })

  test('a pin can be aimed and dropped with the keyboard alone', async ({ app, page }) => {
    await app.pinToggle().focus()
    await page.keyboard.press('Enter')
    const aim = app.pinAim()
    await expect(aim).toBeFocused()
    await expect(aim).toHaveAccessibleName(/^Drop the pin here, near /, { timeout: 30_000 })
    await expect(page.getByRole('status').filter({ hasText: /^Near / })).toHaveCount(1)

    // Escape cancels and goes back to the toggle.
    await page.keyboard.press('Escape')
    await expect(aim).toBeHidden()
    await expect(app.pinToggle()).toBeFocused()
    await expect(app.pinToggle()).toHaveAttribute('aria-pressed', 'false')

    // Arrow keys move the aim; Enter drops the pin and moves focus into its details.
    await page.keyboard.press('Enter')
    await expect(aim).toBeFocused()
    await page.keyboard.press('ArrowLeft')
    await page.keyboard.press('ArrowUp')
    await expect(aim).toHaveAccessibleName(/^Drop the pin here, near /)
    const near = (await aim.getAttribute('aria-label'))!.replace(/^Drop the pin here, near /, '')
    await page.keyboard.press('Enter')
    const details = app.details(`Pin near ${near}`)
    await expect(details).toBeVisible()
    await expect(app.detail('Feels like', 'Pressure')).toBeFocused()

    // Escape closes the details and puts focus on the new pin.
    await page.keyboard.press('Escape')
    await expect(details).toBeHidden()
    await expect(app.pin(near)).toBeFocused()
  })
})
