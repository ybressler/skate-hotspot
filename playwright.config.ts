import { defineConfig, devices } from '@playwright/test'

// PW_PORT lets several checkouts (e.g. git worktrees) run the suite at the same time.
const PORT = Number(process.env.PW_PORT ?? 4173)
// PERF=1 runs only the opt-in performance check (e2e/perf.spec.ts); see TESTING.md.
const PERF = process.env.PERF === '1'
const desktop = { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 900 } }
const phone = devices['Pixel 7']
// PERF_GPU=1 asks headless Chromium for the real GPU instead of software WebGL.
const gpu = process.env.PERF_GPU ? { launchOptions: { args: ['--enable-gpu', '--ignore-gpu-blocklist', '--use-angle=metal'] } } : {}

/**
 * UI contract tests: a small set of user-visible promises checked in a real browser
 * against the production build, on a desktop and a phone viewport.
 * See TESTING.md for what belongs here and how to write tests that survive refactors.
 */
export default defineConfig({
  testDir: 'e2e',
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  // CI runners render WebGL in software; fewer parallel browsers keeps the 3D tests stable.
  workers: process.env.CI ? 2 : undefined,
  reporter: process.env.CI ? 'github' : 'list',
  use: {
    baseURL: `http://localhost:${PORT}`,
    trace: 'retain-on-failure',
    reducedMotion: 'reduce',
  },
  projects: PERF
    ? [
        { name: 'perf-desktop', testMatch: 'perf.spec.ts', use: { ...desktop, ...gpu } },
        { name: 'perf-phone', testMatch: 'perf.spec.ts', use: { ...phone, ...gpu } },
      ]
    : [
        { name: 'desktop', testIgnore: 'perf.spec.ts', use: desktop },
        { name: 'phone', testIgnore: 'perf.spec.ts', use: phone },
      ],
  webServer: {
    // The same build that goes live (Pages mode, with its Content Security Policy), so a
    // CSP violation shows up as a console error and fails the suite.
    command: `npx vite build --mode pages --base=./ --logLevel error && npx vite preview --port ${PORT} --strictPort`,
    url: `http://localhost:${PORT}`,
    stdout: 'ignore',
    // Always build and serve fresh: reusing a running server can test a stale build.
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
