import { expect, test, type Page } from '@playwright/test'
import { databaseReady, idb } from './idb.ts'

test.use({ timezoneId: 'America/Los_Angeles' })

const dailyRepeat = {
  id: '10000000-0000-4000-8000-000000000001', title: 'Take meds', freq: 'daily', weekdays: [], month_day: null,
  interval_days: null, starts_on: '2026-12-07', paused: false, effort: null, minutes: null, hands_on: null,
  important: false, created_at: '2026-12-07T17:00:00Z', updated_at: '2026-12-07T17:00:00Z', deleted_at: null,
}

const days = async (page: Page, status: string) =>
  (await idb(page, 'tasks')).filter(t => t.status === status).map(t => t.period_start).sort()

async function openWithDailyRepeat(page: Page, time: string) {
  await page.clock.install({ time: new Date(time) })
  await page.goto('#/now')
  await databaseReady(page)
  await idb(page, 'repeats', dailyRepeat)
  await page.reload()
  await expect.poll(() => days(page, 'open')).toEqual(['2026-12-07'])
}

const comeBack = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('focus')))

test('40 days later there is still one open copy, and 1 am belongs to the day before', async ({ page }) => {
  await openWithDailyRepeat(page, '2026-12-07T09:00:00-08:00')

  await page.clock.setSystemTime(new Date('2027-01-16T09:00:00-08:00'))
  await comeBack(page)
  await expect.poll(() => days(page, 'open')).toEqual(['2027-01-16'])
  expect(await days(page, 'lapsed')).toEqual(['2026-12-07'])

  // A second repeat shows that the 1 am open really refreshed, and which day it used.
  await idb(page, 'repeats', { ...dailyRepeat, id: '10000000-0000-4000-8000-000000000002', starts_on: '2027-01-16' })
  await page.clock.setSystemTime(new Date('2027-01-17T01:00:00-08:00'))
  await page.reload()
  await expect.poll(() => days(page, 'open')).toEqual(['2027-01-16', '2027-01-16'])
  expect(await idb(page, 'tasks')).toHaveLength(3)
})

test('the day turning over while the app is open brings the next copy', async ({ page }) => {
  await openWithDailyRepeat(page, '2026-12-07T09:00:00-08:00')
  await page.clock.setSystemTime(new Date('2026-12-08T03:59:30-08:00'))
  await page.clock.runFor('02:00')
  await expect.poll(() => days(page, 'open')).toEqual(['2026-12-08'])
  expect(await days(page, 'lapsed')).toEqual(['2026-12-07'])
})
