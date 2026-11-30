import type { Page, TestInfo } from '@playwright/test'
import { expect, test } from './fixtures'

/**
 * Opt-in runtime performance check: `npm run perf`, or `PERF=1 npx playwright test`.
 * Not part of the UI contract. Timings vary by machine, so the ceilings are generous and
 * only catch big regressions; the printed table is for comparing before and after a change.
 *
 * Headless Chromium draws WebGL in software and reports itself as automated, so the 3D views
 * take their low-power path. PERF_FULL=1 hides automation (full-quality path) and
 * PERF_GPU=1 asks for the real GPU, to measure what most visitors get.
 */

declare global {
  interface Window {
    __perf: { cls: number; shifts: { value: number; at: number; nodes: string[] }[]; drawing: number; draws: number }
  }
}

test.use({ reducedMotion: 'no-preference' })
test.describe.configure({ mode: 'serial' })

const results: Record<string, Record<string, string>> = {}
function record(info: TestInfo, metric: string, value: string) {
  ;(results[metric] ??= {})[info.project.name] = value
}
const ms = (v: number) => `${Math.round(v)} ms`
test.afterAll(() => {
  const projects = [...new Set(Object.values(results).flatMap((r) => Object.keys(r)))]
  if (!projects.length) return
  const rows = Object.entries(results).map(([metric, r]) => [metric, ...projects.map((p) => r[p] ?? '–')])
  const widths = [0, ...projects.map((_, i) => i + 1)].map((i) => Math.max(...[['metric', ...projects][i], ...rows.map((r) => r[i])].map((c) => c.length)))
  const line = (cells: string[]) => cells.map((c, i) => (i ? c.padStart(widths[i]) : c.padEnd(widths[i]))).join('  ')
  console.log(['', line(['metric', ...projects]), ...rows.map(line), ''].join('\n'))
})

test.beforeEach(async ({ page }) => {
  if (process.env.PERF_FULL) await page.addInitScript(() => Object.defineProperty(Navigator.prototype, 'webdriver', { get: () => false }))
  await page.addInitScript(() => {
    const perf = (window.__perf = { cls: 0, shifts: [] as { value: number; at: number; nodes: string[] }[], drawing: 0, draws: 0 })
    const describe = (n: Node | null) => {
      if (!(n instanceof Element)) return n?.nodeName ?? '?'
      return `${n.tagName.toLowerCase()}${n.id ? `#${n.id}` : ''}${n.classList.length ? `.${[...n.classList].join('.')}` : ''}`
    }
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as (PerformanceEntry & { value: number; hadRecentInput: boolean; sources?: { node: Node | null }[] })[]) {
        if (e.hadRecentInput) continue
        perf.cls += e.value
        perf.shifts.push({ value: e.value, at: Math.round(e.startTime), nodes: (e.sources ?? []).map((s) => describe(s.node)) })
      }
    }).observe({ type: 'layout-shift', buffered: true })
    // The drawing counts as painted once the frame after it enters the page has been drawn
    // (a message posted from requestAnimationFrame arrives after that paint).
    const mo = new MutationObserver(() => {
      if (document.querySelector('[role="tabpanel"] svg')) {
        mo.disconnect()
        requestAnimationFrame(() => {
          const ch = new MessageChannel()
          ch.port1.onmessage = () => (perf.drawing = performance.now())
          ch.port2.postMessage(0)
        })
      }
    })
    mo.observe(document, { childList: true, subtree: true })
    // Count WebGL draw calls without touching the app.
    for (const proto of [WebGLRenderingContext.prototype, WebGL2RenderingContext.prototype] as unknown as Record<string, (...a: unknown[]) => unknown>[]) {
      for (const name of ['drawArrays', 'drawElements', 'drawArraysInstanced', 'drawElementsInstanced', 'drawRangeElements']) {
        const original = proto[name]
        if (!original) continue
        proto[name] = function (this: unknown, ...args: unknown[]) {
          perf.draws++
          return original.apply(this, args)
        }
      }
    }
  })
})

/** Clicks inside the page and resolves with the ms until `ready()` holds on a frame. */
async function timeUntil(page: Page, click: string, ready: string): Promise<number> {
  return page.evaluate(
    ([click, ready]) =>
      new Promise<number>((resolve, reject) => {
        const el = [...document.querySelectorAll<HTMLElement>('[role="radio"]')].find((b) => new RegExp(click).test(b.getAttribute('aria-label') ?? b.textContent?.trim() ?? ''))
        if (!el) return reject(new Error(`no radio matching ${click}`))
        const check = new Function(`return (${ready})`) as () => boolean
        const t0 = performance.now()
        el.click()
        const poll = () => (check() ? resolve(performance.now() - t0) : performance.now() - t0 > 30_000 ? reject(new Error('timed out')) : requestAnimationFrame(poll))
        requestAnimationFrame(poll)
      }),
    [click, ready],
  )
}

// The 3D view is showing once the canvas is in and at least one spot has been placed on it.
const SHOWING_3D = `!!document.querySelector('[role="tabpanel"] canvas') && [...document.querySelectorAll('[role="tabpanel"] button[data-zone]')].some((b) => !b.hidden && b.offsetParent)`
const SHOWING_DRAWING = `!!document.querySelector('[role="tabpanel"] svg')`

test('bench: first paint, layout shift, 3D toggle and foot switch', async ({ app, page }, info) => {
  test.slow()
  await app.open()
  await expect(app.spot('Big-toe joint')).toBeVisible({ timeout: 30_000 })
  // Let late work (lazy panels, fonts) land before reading layout shift.
  await page.waitForTimeout(1500)
  const load = await page.evaluate(() => ({ ...window.__perf, fcp: performance.getEntriesByName('first-contentful-paint')[0]?.startTime ?? 0 }))
  record(info, 'first contentful paint', ms(load.fcp))
  record(info, 'drawing painted', ms(load.drawing))
  record(info, 'layout shift at load (CLS)', load.cls.toFixed(4))
  if (load.cls > 0.01) console.log(`${info.project.name} layout shifts:`, JSON.stringify(load.shifts))

  const toDrawing = await timeUntil(page, '^Drawing$', SHOWING_DRAWING)
  const backTo3d = await timeUntil(page, '^3D$', SHOWING_3D)
  record(info, '3D → drawing', ms(toDrawing))
  record(info, 'drawing → 3D (switch back)', ms(backTo3d))

  const footSwitch = await timeUntil(page, '^Left skate', SHOWING_3D)
  record(info, 'foot switch in 3D', ms(footSwitch))

  // 0.03 before the 3D stage reserved its height; Google's 'good' threshold is 0.1.
  expect(load.cls, 'layout shift at load').toBeLessThan(0.02)
  expect(load.drawing, 'drawing painted').toBeLessThan(4000)
  expect(backTo3d, 'drawing → 3D').toBeLessThan(3000)
  expect(footSwitch, 'foot switch').toBeLessThan(3000)
})

test('motion lab: draw calls per frame', async ({ app, page }, info) => {
  test.slow()
  await app.open('#motion')
  await expect(page.getByRole('region', { name: '3D skater' }).locator('canvas')).toBeVisible({ timeout: 30_000 })
  await page.waitForTimeout(1500)
  const { perFrame, fps } = await page.evaluate(
    () =>
      new Promise<{ perFrame: number; fps: number }>((resolve) => {
        let frames = 0
        let draws = 0
        let last = window.__perf.draws
        const t0 = performance.now()
        const tick = () => {
          const d = window.__perf.draws - last
          last = window.__perf.draws
          if (d > 0) {
            frames++
            draws += d
          }
          const t = performance.now() - t0
          if (t < 2000) requestAnimationFrame(tick)
          else resolve({ perFrame: frames ? draws / frames : 0, fps: (frames * 1000) / t })
        }
        requestAnimationFrame(tick)
      }),
  )
  record(info, 'motion lab draw calls per frame', perFrame.toFixed(0))
  record(info, 'motion lab frames drawn per second', fps.toFixed(0))
  expect(perFrame, 'draw calls per frame').toBeLessThan(200)
})
