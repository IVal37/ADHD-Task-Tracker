import { expect, test, type Page } from '@playwright/test'
import { button, captureField, openNow, startLit } from './helpers.ts'
import { idb, open, task } from './idb.ts'
import { litCount } from './lit.ts'

const bar = (page: Page) => page.getByRole('progressbar', { name: 'Time' })

test.use({ timezoneId: 'America/Los_Angeles' })

const meds = task(1, { title: 'Refill meds', effort: 1, minutes: 5, first_step: 'open the pharmacy app' })
const row = async (page: Page) => (await idb(page, 'tasks')).find(t => t.title === 'Refill meds')!

async function start(page: Page) {
  await openNow(page, [meds])
  await button(page, 'Just pick something').click()
  await startLit(page).click()
  await expect(button(page, 'Done')).toBeVisible()
}

test('nothing else is on the screen', async ({ page }) => {
  await start(page)
  await expect(page).toHaveURL(/#\/doing$/)
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Refill meds')
  await expect(page.getByText('First: open the pharmacy app')).toBeVisible()
  await expect(page.getByRole('navigation')).toHaveCount(0)
  await expect(captureField(page)).toHaveCount(0)
  expect(await litCount(page)).toBe(1)
})

test('the bar moves once a minute, stops when full, and shows numbers only when tapped', async ({ page }) => {
  await start(page)
  await expect(bar(page)).toHaveAttribute('aria-valuetext', '0 of 5 minutes')
  await expect(bar(page)).toHaveAttribute('aria-valuemax', '5')
  await expect(page.getByText('of 5 minutes')).toHaveCount(0)
  await page.clock.runFor('01:00')
  await expect(bar(page)).toHaveAttribute('aria-valuenow', '1')
  await page.clock.runFor('10:00')
  await expect(bar(page)).toHaveAttribute('aria-valuetext', '5 of 5 minutes')
  await button(page, 'Show minutes').click()
  await expect(button(page, 'Show minutes')).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('5 of 5 minutes')).toBeVisible()
  await expect(button(page, 'Done')).toBeVisible()
})

test('a reload picks the bar up where it was', async ({ page }) => {
  await start(page)
  await page.clock.runFor('02:00')
  await page.reload()
  await expect(bar(page)).toHaveAttribute('aria-valuetext', '2 of 5 minutes')
  await button(page, 'Stop here').click()
  await expect(page).toHaveURL(/#\/now$/)
  await expect(page.getByText('Started. That counts.')).toBeVisible()
})

test('Done finishes it and counts it', async ({ page }) => {
  await start(page)
  await button(page, 'Done').click()
  await expect(page).toHaveURL(/#\/now$/)
  await expect(page.getByText('Done today: 1')).toBeVisible()
  await expect(page.getByText('Started. That counts.')).toHaveCount(0)
  expect((await row(page)).status).toBe('done')
})

test('Stop here keeps the task open', async ({ page }) => {
  await start(page)
  await button(page, 'Stop here').click()
  await expect(page.getByText('Started. That counts.')).toBeVisible()
  await expect(startLit(page)).toBeVisible()
  expect((await row(page)).status).toBe('open')
})

test('the back button is Stop here', async ({ page }) => {
  await start(page)
  await page.goBack()
  await expect(page).toHaveURL(/#\/now$/)
  await expect(page.getByText('Started. That counts.')).toBeVisible()
})

test('Add a thought saves and stays on the task', async ({ page }) => {
  await start(page)
  await button(page, 'Add a thought').click()
  await expect(captureField(page)).toBeFocused()
  await captureField(page).fill('buy stamps')
  await expect(button(page, 'Done')).toHaveAttribute('data-dim', 'true')
  expect(await litCount(page)).toBe(1)
  await captureField(page).press('Enter')
  await expect(page.getByText('Saved. buy stamps')).toBeVisible()
  await expect(captureField(page)).toHaveCount(0)
  await expect(page.getByRole('group', { name: 'How often' })).toHaveCount(0)
  await expect(page).toHaveURL(/#\/doing$/)
  expect(await litCount(page)).toBe(1)
  expect((await idb(page, 'tasks')).map(t => t.title)).toContain('buy stamps')
})

test('a half-typed thought on Now is still there afterwards', async ({ page }) => {
  await openNow(page, [meds])
  await button(page, 'Just pick something').click()
  await captureField(page).fill('half a thought')
  await startLit(page).click()
  await button(page, 'Stop here').click()
  await expect(captureField(page)).toHaveValue('half a thought')
})

test('with nothing started, the address goes to Now', async ({ page }) => {
  await open(page, '#/doing')
  await expect(page).toHaveURL(/#\/now$/)
  await expect(page.getByText('Started. That counts.')).toHaveCount(0)
})
