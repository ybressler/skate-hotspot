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
    // Nothing leaves the machine: the app is self-contained, so any outside request is blocked.
    await page.route((url) => !['localhost', '127.0.0.1'].includes(url.hostname), (route) => route.abort())
    await provide(page)
    expect(errors, 'the page logged errors').toEqual([])
  },
  app: async ({ page }, provide, testInfo) => {
    await provide(new App(page, testInfo.project.name === 'phone'))
  },
})

export { expect }
