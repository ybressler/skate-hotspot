import { expect, test } from './fixtures'

/** What the public site promises about how it's delivered: own fonts, a strict CSP, no third parties. */
test('serves its own fonts, a strict CSP and makes no third-party requests', async ({ app, page }) => {
  const external: string[] = []
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (!['localhost', '127.0.0.1'].includes(u.hostname) && !u.protocol.startsWith('data') && !u.protocol.startsWith('blob')) external.push(r.url())
  })
  await app.open()
  await expect(page.getByText('Example fitting.')).toBeVisible()

  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')
  expect(csp).toContain("default-src 'self'")
  expect(csp).toContain("script-src 'self'")
  expect(csp).not.toContain('unsafe-inline')
  expect(csp).not.toContain('unsafe-eval')
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'strict-origin-when-cross-origin')

  // Every family the design uses has actually loaded from this site.
  const loaded = await page.evaluate(async () => {
    await document.fonts.ready
    const families = ['Archivo', 'Source Sans 3', 'Martian Mono']
    return Object.fromEntries(families.map((f) => [f, document.fonts.check(`16px "${f}"`) && [...document.fonts].some((ff) => ff.family.replace(/"/g, '') === f && ff.status === 'loaded')]))
  })
  expect(loaded).toEqual({ Archivo: true, 'Source Sans 3': true, 'Martian Mono': true })

  // The 3D view and the motion lab load too, still without leaving the site.
  await app.section('Motion lab')
  await expect(page.getByRole('heading', { name: 'Form', exact: true })).toBeVisible({ timeout: 15_000 })
  expect(external, 'requests to other hosts').toEqual([])
})
