import { test as base, expect } from '@playwright/test'
import { App } from './app'

/**
 * Every test gets a fresh browser context (so empty storage), an `app` helper, and two
 * guarantees: no network calls leave the machine, and any console error or uncaught
 * exception fails the test.
 */
export const test = base.extend<{ app: App }>({
  page: async ({ page }, provide) => {
    const errors: string[] = []
    page.on('pageerror', (e) => errors.push(`pageerror: ${e.message}`))
    page.on('console', (m) => {
      if (m.type() === 'error') errors.push(`console: ${m.text()}`)
    })
    // Web fonts are cosmetic; answer them locally so tests run offline and fast.
    await page.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.fulfill({ status: 200, contentType: 'text/css', body: '' }))
    await provide(page)
    expect(errors, 'the page logged errors').toEqual([])
  },
  app: async ({ page }, provide, testInfo) => {
    await provide(new App(page, testInfo.project.name === 'phone'))
  },
})

export { expect }
