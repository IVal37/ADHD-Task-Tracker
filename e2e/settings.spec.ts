import { expect, test, type Page } from '@playwright/test'
import { idb, repeat, seed } from './idb.ts'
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
