import { expect, test, type Page } from '@playwright/test'
import { readFileSync } from 'node:fs'
import { button, captureField, comeBack } from './helpers.ts'
import { idb, seed, task } from './idb.ts'
import { litCount } from './lit.ts'
import { fakeSupabase, goodCode, user } from './supabase.ts'

// The fake server answers requests from the page, which a service worker would hide.
test.use({ serviceWorkers: 'block' })

const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true })
const signedIn = (page: Page) => page.getByText(`Signed in as ${user.email}`)
const synced = (page: Page) => page.getByText('Everything is synced.')
const dialog = (page: Page) => page.getByRole('dialog', { name: 'Delete your account?' })

async function start(page: Page) {
  const server = await fakeSupabase(page)
  await seed(page, '#/settings', { tasks: [task(1, { title: 'call mom' })] })
  return server
}

async function signIn(page: Page) {
  await field(page, 'Email').fill(user.email)
  await button(page, 'Send code').click()
  await field(page, 'Code from the email').fill(goodCode)
  await button(page, 'Sign in').click()
  await expect(signedIn(page)).toBeVisible()
  await expect(synced(page)).toBeVisible()
}

test('signing in takes an email and a code, and uploads what is on the device', async ({ page }) => {
  const server = await start(page)
  await field(page, 'Email').fill(user.email)
  await button(page, 'Send code').click()
  await expect(page.getByText(`We emailed a code to ${user.email}.`)).toBeVisible()
  expect(await litCount(page)).toBe(0)

  await field(page, 'Code from the email').fill('000000')
  await button(page, 'Sign in').click()
  await expect(page.getByText("That code didn't work. Check it, or send a new one.")).toBeVisible()

  await field(page, 'Code from the email').fill(goodCode)
  await button(page, 'Sign in').click()
  await expect(signedIn(page)).toBeVisible()
  await expect(synced(page)).toBeVisible()
  expect(server.sent('POST /rest/v1/tasks')[0].body).toMatchObject([{ title: 'call mom' }])
  expect(server.sent('PATCH /rest/v1/profiles')[0].body).toHaveProperty('timezone')
  expect(await litCount(page)).toBe(0)

  // It is still signed in after a reload.
  await page.reload()
  await expect(signedIn(page)).toBeVisible()
})

test('with no connection, adding and finishing still happen at once, and are sent later', async ({ page }) => {
  const server = await start(page)
  await signIn(page)
  server.down = true

  await page.getByRole('link', { name: 'List', exact: true }).click()
  await captureField(page).fill('buy stamps')
  await button(page, 'Add').click()
  await page.getByRole('checkbox', { name: 'buy stamps' }).check()
  await expect(page.getByRole('button', { name: 'Done today: 1' })).toBeVisible()

  await page.getByRole('link', { name: 'Settings' }).click()
  await expect(page.getByText('Some changes are waiting to sync.')).toBeVisible()
  server.down = false
  await page.evaluate(() => window.dispatchEvent(new Event('online')))
  await expect(synced(page)).toBeVisible()
  expect(JSON.stringify(server.sent('POST /rest/v1/tasks'))).toContain('buy stamps')
})

test('after a change of time zone, coming back to the app updates the profile', async ({ page }) => {
  const server = await start(page)
  await signIn(page)
  const here = await page.evaluate(() => Intl.DateTimeFormat().resolvedOptions().timeZone)
  await expect.poll(() => server.profile.timezone).toBe(here)

  server.profile.timezone = 'Pacific/Chatham' // where it was last opened
  await comeBack(page)
  await expect.poll(() => server.profile.timezone).toBe(here)
})

test('signing out clears the tasks from this device', async ({ page }) => {
  await start(page)
  await signIn(page)
  await button(page, 'Sign out').click()
  await expect(field(page, 'Email')).toBeVisible()
  expect(await idb(page, 'tasks')).toHaveLength(0)
  await page.getByRole('link', { name: 'Now', exact: true }).click()
  await expect(page.getByText("Nothing here yet. Add one thing that's on your mind.")).toBeVisible()
})

test('signing out with unsent changes says so first', async ({ page }) => {
  const server = await start(page)
  await signIn(page)
  server.down = true
  await comeBack(page) // a sync that is failing must not hold up Sign out
  await captureField(page).fill('not sent')
  await button(page, 'Add').click()
  await button(page, 'Sign out').click()
  await expect(page.getByText("Some changes haven't synced yet. Signing out now removes them for good.")).toBeVisible()
  expect(await idb(page, 'tasks')).toHaveLength(2)

  await button(page, 'Stay signed in').click()
  await expect(signedIn(page)).toBeVisible()
  await button(page, 'Sign out').click()
  await button(page, 'Sign out anyway').click()
  await expect(field(page, 'Email')).toBeVisible()
  expect(await idb(page, 'tasks')).toHaveLength(0)
})

test('Export everything saves a file of the tasks, signed out', async ({ page }) => {
  await start(page)
  const [download] = await Promise.all([page.waitForEvent('download'), button(page, 'Export everything').click()])
  expect(download.suggestedFilename()).toMatch(/^sidedoor-\d{4}-\d{2}-\d{2}\.json$/)
  const file = JSON.parse(readFileSync(await download.path(), 'utf8'))
  expect(file.tasks).toMatchObject([{ title: 'call mom' }])
  expect(Object.keys(file)).toEqual(['exported_at', 'settings', 'repeats', 'tasks'])
})

test('deleting the account asks first, then removes it and clears the device', async ({ page }) => {
  const server = await start(page)
  await expect(button(page, 'Delete account')).toHaveCount(0)
  await signIn(page)

  await button(page, 'Delete account').click()
  await dialog(page).getByRole('button', { name: 'Cancel' }).click()
  await expect(dialog(page)).toBeHidden()
  expect(server.sent('POST /functions/v1/delete-account')).toHaveLength(0)

  await button(page, 'Delete account').click()
  await dialog(page).getByRole('button', { name: 'Delete account' }).click()
  await expect(page.getByText('Account deleted.')).toBeVisible()
  await expect(dialog(page)).toBeHidden()
  expect(server.sent('POST /functions/v1/delete-account')).toHaveLength(1)
  expect(await idb(page, 'tasks')).toHaveLength(0)
})

test('if the account cannot be deleted, nothing is removed', async ({ page }) => {
  const server = await start(page)
  await signIn(page)
  await button(page, 'Delete account').click()
  server.down = true
  await dialog(page).getByRole('button', { name: 'Delete account' }).click()
  await expect(page.getByText("Couldn't delete the account. Check your connection and try again.")).toBeVisible()
  expect(await idb(page, 'tasks')).toHaveLength(1)
})

test('screenshots of Settings with an account', async ({ page }, info) => {
  const dir = process.env.SCREENSHOT_DIR
  test.skip(!dir || info.project.name !== 'phone', 'only with SCREENSHOT_DIR, at phone size')
  const shot = async (name: string, fullPage = true) => {
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      await page.screenshot({ path: `${dir}/${name}-${scheme === 'light' ? 'day' : 'dusk'}.png`, fullPage })
    }
  }
  const server = await start(page)
  await shot('account-out', false)
  await shot('account-out-full')
  await field(page, 'Email').fill(user.email)
  await button(page, 'Send code').click()
  await expect(field(page, 'Code from the email')).toBeVisible()
  await shot('account-code', false)
  await field(page, 'Code from the email').fill(goodCode)
  await button(page, 'Sign in').click()
  await expect(synced(page)).toBeVisible()
  await shot('account-in')
  await button(page, 'Delete account').click()
  await shot('account-delete', false)
  await dialog(page).getByRole('button', { name: 'Cancel' }).click()
  server.down = true
  await captureField(page).fill('not sent')
  await button(page, 'Add').click()
  await button(page, 'Sign out').click()
  await shot('account-warning')
})
