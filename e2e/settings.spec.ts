import { expect, test, type Page } from '@playwright/test'
import { idb, open, repeat, seed } from './idb.ts'
import { litCount } from './lit.ts'

test.use({ timezoneId: 'America/Los_Angeles' })

const days = async (page: Page, status: string) =>
  (await idb(page, 'tasks')).filter(t => t.status === status).map(t => t.period_start).sort()
const select = (page: Page) => page.getByRole('combobox', { name: 'New day starts at' })

async function start(page: Page, local: string) {
  await page.clock.install({ time: new Date(`${local}:00-08:00`) })
  await seed(page, '#/settings', { repeats: [repeat(1, { starts_on: '2026-12-01' })] })
}

test('an earlier start brings the new day at once', async ({ page }) => {
  await start(page, '2026-12-08T02:00')
  await expect.poll(() => days(page, 'open')).toEqual(['2026-12-07'])
  await select(page).selectOption({ label: 'Midnight' })
  await expect.poll(() => days(page, 'open')).toEqual(['2026-12-08'])
  expect(await days(page, 'lapsed')).toEqual(['2026-12-07'])
})

test('a later start never turns today back into yesterday', async ({ page }) => {
  await start(page, '2026-12-08T05:00')
  await expect.poll(() => days(page, 'open')).toEqual(['2026-12-08'])
  await select(page).selectOption({ label: '6 am' })
  await expect(page.getByText('Saved.')).toBeVisible()
  await page.reload()
  await expect(select(page)).toHaveValue('6')
  await expect.poll(() => days(page, 'open')).toEqual(['2026-12-08'])
  expect(await idb(page, 'tasks')).toHaveLength(1)
  expect(await litCount(page)).toBe(0)
})

test('a chosen theme wins over the system, and is there before the first paint', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await open(page, '#/settings')
  const ground = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  const day = await ground()
  await page.getByRole('button', { name: 'Dusk', exact: true }).click()
  await expect(page.getByRole('button', { name: 'Dusk', exact: true })).toHaveAttribute('aria-pressed', 'true')
  expect(await ground()).not.toBe(day)

  // Notes the theme at the moment <body> appears, before any of the app's code has run.
  await page.addInitScript(() => {
    new MutationObserver((_, observer) => {
      if (!document.body) return
      ;(window as unknown as { early: string | undefined }).early = document.documentElement.dataset.theme
      observer.disconnect()
    }).observe(document, { childList: true, subtree: true })
  })
  await page.reload()
  expect(await page.evaluate(() => (window as unknown as { early: string | undefined }).early)).toBe('dusk')
  expect(await page.evaluate(() => [...document.querySelectorAll<HTMLMetaElement>('meta[name="theme-color"]')].map(m => m.media)))
    .toEqual(['not all', 'all'])

  await page.getByRole('button', { name: 'Same as this device' }).click()
  expect(await ground()).toBe(day)
  await page.getByRole('checkbox', { name: 'Lower contrast' }).check()
  expect(await page.evaluate(() => document.documentElement.dataset.contrast)).toBe('lower')
  expect(await litCount(page)).toBe(0)
})
