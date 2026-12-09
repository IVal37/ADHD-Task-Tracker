// Runs the app against a real Supabase project. Never in CI. See e2e/live/live.spec.ts.
import { defineConfig } from '@playwright/test'

const port = 4173

export default defineConfig({
  testDir: 'e2e/live',
  workers: 1,
  timeout: 90_000,
  expect: { timeout: 20_000 },
  use: { baseURL: `http://localhost:${port}/`, browserName: 'chromium', viewport: { width: 390, height: 844 } },
  webServer: {
    command: `npm run build && npm run preview -- --port ${port} --strictPort`,
    url: `http://localhost:${port}/`,
    env: {
      BASE_PATH: '/',
      VITE_SUPABASE_URL: process.env.LIVE_SUPABASE_URL ?? '',
      VITE_SUPABASE_PUBLISHABLE_KEY: process.env.LIVE_SUPABASE_PUBLISHABLE_KEY ?? '',
    },
    reuseExistingServer: false,
    timeout: 120_000,
  },
})
