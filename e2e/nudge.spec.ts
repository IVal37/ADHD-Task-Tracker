// The daily nudge in Settings. The browser's push service is pretended; the server is the usual fake.
import { expect, test, type Page } from '@playwright/test'
import { button, comeBack } from './helpers.ts'
import { idb, open } from './idb.ts'
import { litCount } from './lit.ts'
import { fakeSupabase, signIn } from './supabase.ts'

test.use({ serviceWorkers: 'block' })

const here = 'https://push.test/this-device'
const section = (page: Page) => page.getByRole('region', { name: 'Daily nudge' })
const time = (page: Page) => section(page).getByRole('combobox', { name: 'Time' })
const elsewhere = (page: Page) => page.getByText('Nudges go to your other device.')

async function pretendPush(page: Page, answer: 'granted' | 'denied' = 'granted') {
  await page.addInitScript(([answer, here]) => {
    const wrap = () => ({
      endpoint: here,
      toJSON: () => ({ endpoint: here, keys: { p256dh: 'key', auth: 'auth' } }),
      unsubscribe: async () => { localStorage.removeItem('pushed'); return true },
    })
    const registration = {
      pushManager: {
        getSubscription: async () => (localStorage.getItem('pushed') ? wrap() : null),
        subscribe: async () => { localStorage.setItem('pushed', '1'); return wrap() },
      },
    }
    Object.defineProperty(navigator, 'serviceWorker', {
      configurable: true,
      value: {
        register: async () => registration, getRegistration: async () => registration,
        ready: Promise.resolve(registration), addEventListener: () => {},
      },
    })
    const Notification = {
      permission: 'default',
      requestPermission: async () => (Notification.permission = answer),
    }
    Object.defineProperty(window, 'Notification', { configurable: true, value: Notification })
  }, [answer, here])
}

async function start(page: Page, answer: 'granted' | 'denied' = 'granted') {
  await pretendPush(page, answer)
  const server = await fakeSupabase(page)
  await open(page, '#/settings')
  return server
}

test('signed out, it says to sign in', async ({ page }) => {
  await start(page)
  await expect(section(page).getByText('Sign in to get a daily nudge.')).toBeVisible()
  await expect(button(page, 'Turn on')).toHaveCount(0)
})

test('turn it on, change the time, turn it off', async ({ page }) => {
  const server = await start(page)
  await signIn(page)
  await expect(time(page)).toHaveValue('09:00:00')
  await time(page).selectOption({ label: '7:30 am' })
  await button(page, 'Turn on').click()
  await expect(button(page, 'Turn off')).toBeVisible()
  await expect(button(page, 'Turn on')).toHaveCount(0)
  expect(server.sent('POST /rest/v1/push_subscriptions')[0].body)
    .toEqual({ endpoint: here, p256dh: 'key', auth: 'auth' })
  await expect.poll(() => server.profile.nudge_at).toBe('07:30:00')
  expect(await litCount(page)).toBe(0)

  await time(page).selectOption({ label: 'Noon' })
  await expect.poll(() => server.profile.nudge_at).toBe('12:00:00')

  await button(page, 'Turn off').click()
  await expect(button(page, 'Turn on')).toBeVisible()
  await expect.poll(() => server.profile.nudge_at).toBeNull()
})

test('a nudge set up on another device can be added to this one', async ({ page }) => {
  const server = await start(page)
  await signIn(page)
  server.profile.nudge_at = '08:00:00'
  server.devices = ['https://push.test/phone']
  await comeBack(page)
  await expect(elsewhere(page)).toBeVisible()
  await expect(time(page)).toHaveValue('08:00:00')
  await expect(button(page, 'Turn off')).toBeVisible()

  await button(page, 'Send them here too').click()
  await expect(button(page, 'Send them here too')).toHaveCount(0)
  await expect(elsewhere(page)).toHaveCount(0)
  expect(server.devices).toContain(here)
  expect(server.profile.nudge_at).toBe('08:00:00')
})

test('with a time set but no device left, it offers to turn on rather than name another', async ({ page }) => {
  const server = await start(page)
  await signIn(page)
  server.profile.nudge_at = '08:00:00'
  await comeBack(page)
  await expect(time(page)).toHaveValue('08:00:00')
  await expect(button(page, 'Turn on')).toBeVisible()
  await expect(elsewhere(page)).toHaveCount(0)
})

test('if notifications are refused, it says where to allow them', async ({ page }) => {
  const server = await start(page, 'denied')
  await signIn(page)
  await button(page, 'Turn on').click()
  await expect(page.getByText("Notifications are blocked. Allow them in your device's settings to get a nudge."))
    .toBeVisible()
  expect(server.sent('POST /rest/v1/push_subscriptions')).toHaveLength(0)
  expect(server.profile.nudge_at).toBeNull()
})

test('signing out takes this device off the list', async ({ page }) => {
  const server = await start(page)
  await signIn(page)
  await button(page, 'Turn on').click()
  await expect(button(page, 'Turn off')).toBeVisible()
  await expect(page.getByText('Everything is synced.')).toBeVisible()

  await button(page, 'Sign out').click()
  await expect(section(page).getByText('Sign in to get a daily nudge.')).toBeVisible()
  expect(server.sent('DELETE /rest/v1/push_subscriptions')).toHaveLength(1)
  expect(server.devices).toEqual([])
  expect(await page.evaluate(() => localStorage.getItem('pushed'))).toBeNull()
  expect((await idb(page, 'settings')).map(row => (row as { key?: string }).key)).not.toContain('nudge_at')
})

test.describe('in an iPhone browser tab', () => {
  test.use({
    userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1',
  })
  test('there is no nudge to set', async ({ page }) => {
    await start(page)
    await signIn(page)
    await expect(section(page)).toHaveCount(0)
  })
})

test('screenshots of the daily nudge', async ({ page }, info) => {
  const dir = process.env.SCREENSHOT_DIR
  test.skip(!dir || info.project.name !== 'phone', 'only with SCREENSHOT_DIR, at phone size')
  const shot = async (name: string) => {
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      await page.screenshot({ path: `${dir}/${name}-${scheme === 'light' ? 'day' : 'dusk'}.png` })
    }
  }
  // Tall enough for all of Settings, so the capture bar doesn't cover what is being looked at.
  await page.setViewportSize({ width: 390, height: 1250 })
  const server = await start(page)
  await shot('nudge-out')
  await signIn(page)
  await expect(button(page, 'Turn on')).toBeVisible()
  await shot('nudge-off')
  server.profile.nudge_at = '08:00:00'
  server.devices = ['https://push.test/phone']
  await comeBack(page)
  await expect(elsewhere(page)).toBeVisible()
  await shot('nudge-elsewhere')
  await button(page, 'Send them here too').click()
  await expect(elsewhere(page)).toHaveCount(0)
  await shot('nudge-on')
})
