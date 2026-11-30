import { defineConfig, devices } from '@playwright/test'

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
    baseURL: 'http://localhost:4173',
    trace: 'retain-on-failure',
    reducedMotion: 'reduce',
  },
  projects: [
    { name: 'desktop', use: { ...devices['Desktop Chrome'], viewport: { width: 1366, height: 900 } } },
    { name: 'phone', use: { ...devices['Pixel 7'] } },
  ],
  webServer: {
    command: 'npx vite build --logLevel error && npx vite preview --port 4173 --strictPort',
    url: 'http://localhost:4173',
    stdout: 'ignore',
    // Always build and serve fresh: reusing a running server can test a stale build.
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
