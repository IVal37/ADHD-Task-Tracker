import { defineConfig } from '@playwright/test'

// Tests run against the production build under the Pages base path, so base-path bugs show up.
const base = '/ADHD-Task-Tracker/'
const port = 4173

export default defineConfig({
  testDir: 'e2e',
  testIgnore: 'live/**', // needs a real project: `npm run e2e:live`
  fullyParallel: true,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: process.env.CI ? 'github' : 'list',
  use: { baseURL: `http://localhost:${port}${base}` },
  projects: [
    { name: 'phone', use: { browserName: 'chromium', viewport: { width: 390, height: 844 }, hasTouch: true } },
    { name: 'desktop', use: { browserName: 'chromium', viewport: { width: 1280, height: 800 } } },
  ],
  webServer: {
    command: `npm run build && npm run preview -- --port ${port} --strictPort`,
    url: `http://localhost:${port}${base}`,
    // A made-up project: the account tests answer its requests themselves.
    env: {
      BASE_PATH: base, VITE_SUPABASE_URL: 'http://supabase.test', VITE_SUPABASE_PUBLISHABLE_KEY: 'sb_publishable_test',
      // Shaped like a push key: 65 bytes. The nudge tests pretend to subscribe with it.
      VITE_VAPID_PUBLIC_KEY: `B${'A'.repeat(86)}`,
    },
    reuseExistingServer: !process.env.CI,
    timeout: 120_000,
  },
})
