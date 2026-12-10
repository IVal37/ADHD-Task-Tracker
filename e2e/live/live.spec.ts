// The "Done when" lines against a real project: two browsers converge, and deleting leaves no rows.
//
// Run `npm run e2e:live` with these set in your shell. Keep the secret key out of every file.
//   LIVE_SUPABASE_URL, LIVE_SUPABASE_PUBLISHABLE_KEY, LIVE_SUPABASE_SECRET_KEY
// The project needs the migrations pushed, delete-account deployed, and http://localhost:4173
// in its ALLOWED_ORIGINS secret. It makes one throwaway user and removes it. No email is sent.
import { expect, test, type Browser, type Page } from '@playwright/test'
import { createClient } from '@supabase/supabase-js'
import { button, captureField } from '../helpers.ts'
import { open } from '../idb.ts'

const url = process.env.LIVE_SUPABASE_URL
const secret = process.env.LIVE_SUPABASE_SECRET_KEY

test('two browsers that both edit offline converge, and deleting the account leaves no rows', async ({ browser }) => {
  test.skip(!url || !secret || !process.env.LIVE_SUPABASE_PUBLISHABLE_KEY, 'needs a real project')
  const admin = createClient(url!, secret!, { auth: { persistSession: false, autoRefreshToken: false } })
  const email = `sidedoor-test-${Date.now()}@example.com`
  let userId = ''

  /** Signs in through the app. The code comes from the admin API, so nothing is emailed. */
  async function device(from: Browser) {
    const context = await from.newContext({ serviceWorkers: 'block' })
    const page = await context.newPage()
    await page.route('**/auth/v1/otp**', route => route.fulfill({
      status: 200, headers: { 'access-control-allow-origin': '*', 'access-control-allow-headers': '*' }, json: {},
    }))
    await open(page, '#/settings')
    await page.getByRole('textbox', { name: 'Email' }).fill(email)
    await button(page, 'Send code').click()
    const link = await admin.auth.admin.generateLink({ type: 'magiclink', email })
    if (link.error) throw link.error
    userId = link.data.user.id
    await page.getByRole('textbox', { name: 'Code from the email' }).fill(link.data.properties.email_otp)
    await button(page, 'Sign in').click()
    await expect(page.getByText('Everything is synced.')).toBeVisible()
    return { context, page }
  }
  const add = async (page: Page, title: string) => {
    await captureField(page).fill(title)
    await button(page, 'Add').click()
  }
  const comeBack = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('focus')))
  const count = async (table: string, column = 'user_id') => {
    const result = await admin.from(table).select('*', { count: 'exact', head: true }).eq(column, userId)
    if (result.error) throw result.error
    return result.count
  }

  try {
    const phone = await device(browser)
    const laptop = await device(browser)

    await phone.context.setOffline(true)
    await laptop.context.setOffline(true)
    await add(phone.page, 'from the phone')
    await add(laptop.page, 'from the laptop')

    await phone.context.setOffline(false)
    await laptop.context.setOffline(false)
    await expect.poll(() => count('tasks')).toBe(2)
    for (const { page } of [phone, laptop]) {
      await page.goto('#/list')
      await comeBack(page)
      await expect(page.getByRole('checkbox', { name: 'from the phone' })).toBeVisible()
      await expect(page.getByRole('checkbox', { name: 'from the laptop' })).toBeVisible()
    }

    await phone.page.goto('#/settings')
    await button(phone.page, 'Delete account').click()
    await phone.page.getByRole('dialog').getByRole('button', { name: 'Delete account' }).click()
    await expect(phone.page.getByText('Account deleted.')).toBeVisible()
    for (const table of ['tasks', 'repeats', 'push_subscriptions', 'subscriptions', 'usage', 'capture_tokens']) {
      expect(await count(table), table).toBe(0)
    }
    expect(await count('profiles', 'id')).toBe(0)
  } finally {
    if (userId) await admin.auth.admin.deleteUser(userId) // already gone when the test passed
  }
})
