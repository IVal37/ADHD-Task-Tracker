import { expect, test, type Page } from '@playwright/test'
import { button, captureField, la } from './helpers.ts'
import { databaseReady, idb, repeat, task } from './idb.ts'
import { litCount } from './lit.ts'
import { fakeSupabase, goodCode, user } from './supabase.ts'

test.use({ timezoneId: 'America/Los_Angeles' })

const heading = (page: Page, name: string) => page.getByRole('heading', { name })
const thought = (page: Page) => heading(page, "What's one thing on your mind?")
const comeBack = (page: Page) => heading(page, 'Want any of these to come back by themselves?')
const starter = (page: Page, name: string) => page.getByRole('checkbox', { name })

async function fresh(page: Page, path = '#/now') {
  await page.clock.install({ time: la('2026-12-08T09:00') })
  await page.goto(path)
}

test('a thought, a couple of repeats, then Now', async ({ page }) => {
  await fresh(page)
  await expect(thought(page)).toBeVisible()
  await expect(page.getByRole('navigation')).toHaveCount(0)
  await expect(captureField(page)).not.toBeFocused()
  await captureField(page).fill('return shoes')
  await button(page, 'Add').click()

  await expect(comeBack(page)).toBeVisible()
  await expect(page.getByRole('checkbox', { checked: true })).toHaveCount(0)
  await expect(button(page, 'Add these')).toHaveCount(0)
  for (const rule of ['Every day', 'Every Tuesday', 'Monthly on the 8th']) {
    await expect(page.getByText(rule).first()).toBeVisible()
  }
  const before = await starter(page, 'Trash').boundingBox()
  await starter(page, 'Take meds').check()
  expect(await starter(page, 'Trash').boundingBox()).toEqual(before)
  await starter(page, 'Trash').check()
  await button(page, 'Add these').click()

  await expect(page).toHaveURL(/#\/now$/)
  await expect(heading(page, "How's your energy?")).toBeVisible()
  await page.getByRole('link', { name: 'List' }).click()
  for (const title of ['return shoes', 'Take meds', 'Trash']) {
    await expect(page.getByRole('checkbox', { name: title })).toBeVisible()
  }
  expect((await idb(page, 'repeats')).map(r => r.title).sort()).toEqual(['Take meds', 'Trash'])
})

test('both questions can be skipped, and it does not come back', async ({ page }) => {
  await fresh(page)
  await button(page, 'Skip').click()
  await button(page, 'Skip').click()
  await expect(page.getByText("Nothing here yet. Add one thing that's on your mind.")).toBeVisible()
  await page.reload()
  await expect(page.getByRole('navigation')).toBeVisible()
  await expect(thought(page)).toHaveCount(0)
})

test('a reload resumes the step', async ({ page }) => {
  await fresh(page)
  await captureField(page).fill('one')
  await captureField(page).press('Enter')
  await expect(comeBack(page)).toBeVisible()
  await page.reload()
  await expect(comeBack(page)).toBeVisible()
})

test('someone with tasks already is not asked', async ({ page }) => {
  await fresh(page)
  await databaseReady(page)
  await idb(page, 'tasks', task(1, { title: 'old task' }))
  await page.reload()
  await expect(page.getByRole('navigation')).toBeVisible()
  await expect(thought(page)).toHaveCount(0)
})

test('?add= fills the first question', async ({ page }) => {
  await fresh(page, '?add=buy%20milk')
  await expect(captureField(page)).toHaveValue('buy milk')
})

const iphone = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1'

test.describe('on an iPhone', () => {
  test.use({ userAgent: iphone })
  const install = (page: Page) => heading(page, 'Add Sidedoor to your home screen first')

  test('a browser tab says how to install first, and what staying costs', async ({ page }) => {
    await fresh(page)
    await expect(install(page)).toBeVisible()
    await expect(page.getByText('Tap Add to Home Screen.')).toBeVisible()
    await expect(page.getByText("Safari deletes a site's data after 7 days")).toBeVisible()
    await button(page, 'Continue in browser').click()
    await expect(thought(page)).toBeVisible()
    await page.reload()
    await expect(thought(page)).toBeVisible()
  })

  test('the installed app starts at the first question', async ({ page }) => {
    await page.addInitScript(() => Object.defineProperty(navigator, 'standalone', { value: true }))
    await fresh(page)
    await expect(thought(page)).toBeVisible()
    await expect(install(page)).toHaveCount(0)
  })
})

test.describe('someone who already has an account', () => {
  test.use({ serviceWorkers: 'block' })

  const signInHere = async (page: Page) => {
    await button(page, 'Sign in').click()
    await page.getByRole('textbox', { name: 'Email', exact: true }).fill(user.email)
    await button(page, 'Send code').click()
    await page.getByRole('textbox', { name: 'Code from the email' }).fill(goodCode)
    await button(page, 'Sign in').click()
  }

  test('signs in from the first question and lands on Now with their tasks, and nothing doubled', async ({ page }) => {
    const server = await fakeSupabase(page)
    server.rows.repeats = [repeat(1, { title: 'Take meds', starts_on: '2026-12-01' })]
    server.rows.tasks = [task(1, { title: 'Email landlord' })]
    await fresh(page)
    await expect(thought(page)).toBeVisible()
    await signInHere(page)

    await expect(page).toHaveURL(/#\/now$/)
    await expect(page.getByRole('navigation')).toBeVisible()
    await page.getByRole('link', { name: 'List' }).click()
    await expect(page.getByRole('checkbox', { name: 'Email landlord' })).toBeVisible()
    await expect(page.getByRole('checkbox', { name: 'Take meds' })).toBeVisible()
    expect((await idb(page, 'repeats')).map(r => r.title)).toEqual(['Take meds'])
    await page.reload()
    await expect(thought(page)).toHaveCount(0)
  })

  test('a new account carries on with the first question', async ({ page }) => {
    await fakeSupabase(page)
    await fresh(page)
    await signInHere(page)
    await expect(thought(page)).toBeVisible()
    await expect(button(page, 'Sign in')).toHaveCount(0)
    await captureField(page).fill('return shoes')
    await button(page, 'Add').click()
    await expect(comeBack(page)).toBeVisible()
  })

  test('Back returns to the question, and Sign in is not lit', async ({ page }) => {
    await fakeSupabase(page)
    await fresh(page)
    await button(page, 'Sign in').click()
    expect(await litCount(page)).toBe(0)
    await button(page, 'Back').click()
    await expect(thought(page)).toBeVisible()
  })
})
