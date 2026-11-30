import { expect, test } from './fixtures'

/** The fix plan reacts to what the skater tells it, and remembers it. */
test('opens on a labelled example with one next change', async ({ app, page }) => {
  await app.open()
  await expect(page.getByText('Example fitting.')).toBeVisible()
  await app.step('Fix plan')
  await expect(app.nextChange()).toBeVisible()
  await expect(app.nextChange().getByRole('heading', { level: 2 })).toHaveText(/toward the big toe/)
})

test('the plan follows the marks and answers', async ({ app }) => {
  await app.open()
  await app.startFresh()
  await app.view('Outside')
  await app.spot('Outer cuff edge').click()
  await app.step('Details')
  await app.openQuestions(/^Skate tests/)
  await app.answer(/Relaxed-ankle stand/, 'Onto the inside edge').click()
  await app.step('Fix plan')
  // A frame that was never set up gets the baseline first…
  await expect(app.nextChange().getByRole('heading', { level: 2 })).toHaveText(/baseline/)
  // …and once it is on the baseline, the skate tipping in moves the frame toward the big toe.
  await app.step('Details')
  await app.openQuestions('Your Eclipse')
  await app.answer('Frame position so far', 'Set to the baseline').click()
  await app.step('Fix plan')
  await expect(app.nextChange().getByRole('heading', { level: 2 })).toHaveText(/toward the big toe/)
})

test('recording a change confirms it and logs it', async ({ app, page }) => {
  await app.open()
  await app.step('Fix plan')
  await app.nextChange().getByRole('button', { name: 'I’ve made this change' }).click()
  await expect(page.getByRole('status').filter({ hasText: 'Recorded' })).toBeVisible()
  await expect(page.getByRole('heading', { name: 'Changes you’ve made' })).toBeVisible()
})

test('your own fitting survives a reload', async ({ app, page }) => {
  await app.open()
  await app.startFresh()
  await app.spot('Ball of foot').click()
  await page.reload()
  await expect(app.spot('Ball of foot')).toHaveAccessibleName(/marked/)
  await expect(page.getByText('Example fitting.')).toBeHidden()
})
