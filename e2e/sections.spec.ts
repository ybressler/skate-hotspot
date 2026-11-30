import { expect, test } from './fixtures'

/** Navigation, the 3D lab, contributing, and phone layout. */
test('sections open from the header and from links', async ({ app, page }) => {
  test.slow() // loads the 3D lab
  await app.open()
  await app.section('Motion lab')
  await expect(page.getByRole('heading', { name: 'Form', exact: true })).toBeVisible({ timeout: 30_000 })
  await app.section('Contribute')
  await expect(page.getByRole('heading', { name: /Share where it hurts/ })).toBeVisible()
  await app.open('#motion')
  await expect(page.getByRole('navigation', { name: 'Sections' }).getByRole('button', { name: 'Motion lab' })).toHaveAttribute('aria-current', 'page')
})

test('the motion lab renders and follows the chosen form', async ({ app, page }) => {
  test.slow() // 3D in a software renderer
  await app.open('#motion')
  // The 3D chunk is large and headless WebGL is software-rendered, so allow it time.
  const stage = page.getByRole('region', { name: '3D skater' })
  await expect(stage.locator('canvas').or(stage.getByText('needs WebGL'))).toBeVisible({ timeout: 30_000 })
  await page.getByRole('radio', { name: /^Pushing off the toes/ }).click()
  await expect(page.getByText('The push goes backward')).toBeVisible()
  // Reduced motion starts paused; play and pause toggle.
  await page.getByRole('button', { name: 'Play' }).click()
  await expect(page.getByRole('button', { name: 'Pause' })).toBeVisible()
})

test('sharing needs consent, then shows in your contributions', async ({ app, page }) => {
  await app.open()
  await app.startFresh()
  await app.spot('Big-toe joint').click()
  await app.section('Contribute')
  const share = page.getByRole('button', { name: 'Share my contribution' })
  await expect(share).toBeDisabled()
  await page.getByLabel('Share my marks and answers without my name or email').check()
  await page.getByLabel('I’m 16 or older').check()
  await page.getByLabel('I understand this is a fitting aid, not medical advice').check()
  await share.click()
  await expect(page.getByRole('status').filter({ hasText: 'Thanks for contributing' })).toBeVisible()
  await expect(page.getByRole('region', { name: 'Your contributions' }).getByText('1 mark', { exact: true })).toBeVisible()
})

test('nothing scrolls sideways on a phone', async ({ app, page }) => {
  test.slow() // visits the 3D lab
  test.skip(!app.phone, 'phone layout only')
  const noSideScroll = async (where: string) => {
    const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])
    expect(sw, `${where} scrolls sideways`).toBeLessThanOrEqual(cw)
  }
  await app.open()
  for (const step of ['Mark', 'Details', 'Fix plan'] as const) {
    await app.step(step)
    await noSideScroll(step)
  }
  await app.section('Motion lab')
  await expect(page.getByRole('heading', { name: 'Form', exact: true })).toBeVisible({ timeout: 30_000 })
  await noSideScroll('Motion lab')
  await app.section('Contribute')
  await noSideScroll('Contribute')
})

test('on the narrowest phones the motion lab fits, and its controls leave the skater uncovered', async ({ app, page }) => {
  test.slow() // 3D in a software renderer
  test.skip(!app.phone, 'phone layout only')
  await page.setViewportSize({ width: 320, height: 640 })
  await app.open('#motion')
  const stage = page.getByRole('region', { name: '3D skater' })
  const view = stage.locator('canvas')
  await expect(view).toBeVisible({ timeout: 30_000 })
  const [sw, cw] = await page.evaluate(() => [document.documentElement.scrollWidth, document.documentElement.clientWidth])
  expect(sw, 'the motion lab scrolls sideways at 320 px').toBeLessThanOrEqual(cw)
  const v = (await view.boundingBox())!
  for (const [name, control] of [
    ['camera buttons', stage.getByRole('group', { name: 'Camera' })],
    ['timeline', stage.getByRole('radiogroup', { name: 'Speed' })],
    ['play button', stage.getByRole('button', { name: 'Play' })],
  ] as const) {
    const b = (await control.boundingBox())!
    const covers = b.x < v.x + v.width && v.x < b.x + b.width && b.y < v.y + v.height && v.y < b.y + b.height
    expect(covers, `the ${name} cover the 3D view`).toBe(false)
  }
})
