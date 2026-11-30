import { createHash } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { expect, test } from './fixtures'

/** What the public site promises about how it's delivered: own fonts, a strict CSP, no third parties. */
test('serves its own fonts, a strict CSP and makes no third-party requests', async ({ app, page }) => {
  const external: string[] = []
  page.on('request', (r) => {
    const u = new URL(r.url())
    if (!['localhost', '127.0.0.1'].includes(u.hostname) && !['data:', 'blob:'].includes(u.protocol)) external.push(r.url())
  })
  await app.open()
  await expect(page.getByText('Example fitting.')).toBeVisible()

  const csp = await page.locator('meta[http-equiv="Content-Security-Policy"]').getAttribute('content')
  expect(csp).toContain("default-src 'self'")
  expect(csp).toContain("script-src 'self'")
  expect(csp).not.toContain('unsafe-inline')
  expect(csp).not.toContain('unsafe-eval')
  await expect(page.locator('meta[name="referrer"]')).toHaveAttribute('content', 'strict-origin-when-cross-origin')

  // Every face the design uses has loaded from this site, including the italic wordmark.
  // ("… Fallback" faces are sized copies of installed fonts, used until these arrive.)
  const faces = await page.evaluate(async () => {
    await document.fonts.ready
    return [...document.fonts]
      .filter((f) => f.status === 'loaded' && !f.family.replace(/"/g, '').endsWith(' Fallback'))
      .map((f) => `${f.family.replace(/"/g, '')} ${f.style}`)
  })
  expect(new Set(faces)).toEqual(new Set(['Archivo normal', 'Archivo italic', 'Source Sans 3 normal', 'Martian Mono normal']))

  // The 3D view and the motion lab load too, still without leaving the site.
  await app.section('Motion lab')
  await expect(page.getByRole('heading', { name: 'Form', exact: true })).toBeVisible({ timeout: 15_000 })
  expect(external, 'requests to other hosts').toEqual([])
})

test('ships the files that browsers, crawlers and link previews ask for', async ({ page }) => {
  await page.goto('./')
  const head = page.locator('head')
  await expect(head.locator('link[rel="canonical"]')).toHaveAttribute('href', 'https://skaterpain.com/')
  await expect(head.locator('meta[property="og:image"]')).toHaveAttribute('content', 'https://skaterpain.com/og-image.png')

  const get = (path: string) => page.request.get(path)
  const manifest = await (await get('manifest.webmanifest')).json()
  expect(manifest.name).toBe('Skate Hotspot')
  for (const icon of manifest.icons as { src: string; type: string }[]) {
    const res = await get(icon.src)
    expect(res.ok(), icon.src).toBe(true)
    expect(res.headers()['content-type']).toContain(icon.type)
  }
  for (const path of ['og-image.png', 'apple-touch-icon.png']) {
    const res = await get(path)
    expect(res.ok(), path).toBe(true)
    expect(res.headers()['content-type']).toContain('image/png')
  }
  expect(await (await get('robots.txt')).text()).toContain('Sitemap: https://skaterpain.com/sitemap.xml')
  expect(await (await get('sitemap.xml')).text()).toContain('<loc>https://skaterpain.com/</loc>')
  expect(await (await get('.well-known/security.txt')).text()).toMatch(/^Contact: https:\/\//m)
  expect(await (await get('404.html')).text()).toContain('url=/')
})

test('the 404 page’s inline style matches the hash its CSP allows', () => {
  const html = readFileSync(new URL('../public/404.html', import.meta.url), 'utf8')
  const style = html.match(/<style>([\s\S]*?)<\/style>/)![1]
  const hash = createHash('sha256').update(style).digest('base64')
  expect(html).toContain(`style-src 'sha256-${hash}'`)
})
