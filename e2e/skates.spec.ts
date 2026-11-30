import { expect, test } from './fixtures'

/** Choosing skates changes the questions, sizes and wheels on offer. */
test('switching between Bont speed boots and urban skates', async ({ app }) => {
  await app.open()
  await app.startFresh()
  await app.step('Details')
  const panel = app.detailsStep()

  await app.answer('Skates', 'Urban skates').click()
  await expect(panel.getByText('Your urban skates')).toBeVisible()
  await expect(panel.getByLabel('Shoe size (EU)')).toBeVisible()
  await expect(app.answer('Wheels', '4×80')).toBeVisible()
  await expect(panel.getByRole('radiogroup', { name: 'Boot', exact: true })).toHaveCount(0)

  await app.answer('Skates', 'Speed skates (Bont)').click()
  await app.answer('Boot', 'Slipstream').click()
  await expect(panel.getByText('Your Slipstream')).toBeVisible()
  const wheels = panel.getByRole('radiogroup', { name: 'Wheels' }).getByRole('radio')
  await expect(wheels).toHaveText(['4×110', '3×125'])
})

test('pain on one foot shows the fault on that skate in the motion lab', async ({ app, page }) => {
  test.slow() // 3D in a software renderer
  await app.open()
  await app.startFresh()
  await app.view('Inside')
  await app.spot('Inner ankle bone').click()
  await app.section('Motion lab')
  await page.getByRole('radio', { name: /^Ankle collapses inward/ }).click()
  await expect(page.getByRole('radiogroup', { name: 'Which skate' }).getByRole('radio', { name: 'Right skate' })).toBeChecked({ timeout: 30_000 })
})
