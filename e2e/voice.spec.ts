// Layer 3 of SPEC 3.2, with Chromium's pretend microphone doing real recording.
import { expect, test, type Page } from '@playwright/test'
import { button, captureField } from './helpers.ts'
import { idb, open } from './idb.ts'
import { litCount } from './lit.ts'
import { fakeSupabase, signIn } from './supabase.ts'

test.use({
  serviceWorkers: 'block',
  permissions: ['microphone'],
  launchOptions: { args: ['--use-fake-ui-for-media-stream', '--use-fake-device-for-media-stream'] },
})

const mic = (page: Page) => button(page, 'Speak a task')
const stop = (page: Page) => button(page, 'Stop listening')
const recording = (page: Page) => page.getByText('Recording. Tap the mic to stop.')
const dictation = (page: Page) => page.getByText('To speak, use the dictation key on your keyboard.')

/** `none`: no speech recognition at all. `silent`: it is there but never starts, as on some iPhones. */
async function speech(page: Page, kind: 'none' | 'silent') {
  await page.addInitScript(kind => {
    const Silent = class { start() {} stop() {} abort() {} }
    for (const name of ['SpeechRecognition', 'webkitSpeechRecognition']) {
      Object.defineProperty(window, name, { value: kind === 'silent' ? Silent : undefined, configurable: true })
    }
  }, kind)
}

async function start(page: Page, kind: 'none' | 'silent' = 'none') {
  await speech(page, kind)
  const server = await fakeSupabase(page)
  await open(page, '#/settings')
  await signIn(page)
  await page.getByRole('link', { name: 'List', exact: true }).click()
  return server
}

/** Long enough for the pretend mic to make some sound. */
async function say(page: Page) {
  await expect(recording(page)).toBeVisible()
  await page.waitForTimeout(500)
  await stop(page).click()
}

test('recording puts the words in the field, and saves nothing until Add', async ({ page }) => {
  const server = await start(page)
  await mic(page).click()
  await say(page)
  await expect(captureField(page)).toHaveValue('Call the dentist')
  expect(server.clips).toHaveLength(1)
  expect(server.clips[0].type).toBe('audio/webm')
  expect(server.clips[0].size).toBeGreaterThan(0)
  expect(await idb(page, 'tasks')).toHaveLength(0)
  expect(await litCount(page)).toBe(1) // Add

  await button(page, 'Add').click()
  await expect(page.getByRole('checkbox', { name: 'Call the dentist' })).toBeVisible()
})

test('speech that never starts hands the same tap to the cloud, and is remembered', async ({ page }) => {
  const server = await start(page, 'silent')
  await mic(page).click()
  await say(page)
  await expect(captureField(page)).toHaveValue('Call the dentist')
  expect(await idb(page, 'settings')).toContainEqual({ key: 'speech_failed', value: true })

  await captureField(page).fill('')
  await mic(page).click()
  // No two second wait the second time.
  await expect(recording(page)).toBeVisible({ timeout: 1000 })
  await say(page)
  await expect(captureField(page)).toHaveValue('Call the dentist')
  expect(server.clips).toHaveLength(2)
})

test('at the monthly cap, it says so and points to dictation', async ({ page }) => {
  const server = await start(page)
  server.transcript = { status: 429, json: { reason: 'cap' } }
  await mic(page).click()
  await say(page)
  await expect(page.getByText("You've used this month's voice clips. The dictation key on your keyboard still works."))
    .toBeVisible()
  await expect(captureField(page)).toHaveValue('')
})

test('if the server cannot be reached, it points to dictation', async ({ page }) => {
  const server = await start(page)
  server.transcript = { status: 502, json: {} }
  await mic(page).click()
  await say(page)
  await expect(dictation(page)).toBeVisible()
})

test('signed out, nothing is recorded or sent', async ({ page }) => {
  await speech(page, 'none')
  const server = await fakeSupabase(page)
  await open(page, '#/list')
  await mic(page).click()
  await expect(dictation(page)).toBeVisible()
  await expect(stop(page)).toHaveCount(0)
  expect(server.clips).toHaveLength(0)
})

test('offline, nothing is recorded', async ({ page, context }) => {
  const server = await start(page)
  await context.setOffline(true)
  await mic(page).click()
  await expect(dictation(page)).toBeVisible()
  expect(server.clips).toHaveLength(0)
})

test('screenshots of the capture bar while recording', async ({ page }, info) => {
  const dir = process.env.SCREENSHOT_DIR
  test.skip(!dir || info.project.name !== 'phone', 'only with SCREENSHOT_DIR, at phone size')
  const server = await start(page)
  const shot = async (name: string) => {
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      await page.screenshot({ path: `${dir}/${name}-${scheme === 'light' ? 'day' : 'dusk'}.png` })
    }
  }
  await mic(page).click()
  await expect(recording(page)).toBeVisible()
  await shot('voice-recording')
  server.transcript = { status: 429, json: { reason: 'cap' } }
  await stop(page).click()
  await expect(page.getByText("You've used this month's voice clips.", { exact: false })).toBeVisible()
  await shot('voice-cap')
})
