import { expect, test, type Page } from '@playwright/test'
import { button, captureField, comeBack, door, la, openNow, startLit } from './helpers.ts'
import { idb, task } from './idb.ts'
import { litCount } from './lit.ts'

test.use({ timezoneId: 'America/Los_Angeles' })

const list = [
  task(1, { title: 'Refill meds', important: true, due_on: '2026-12-09', effort: 1, minutes: 5 }),
  task(2, { title: 'Email landlord', important: true }),
  task(3, { title: 'Pay rent', due_on: '2026-12-08', effort: 3, minutes: 60 }),
]
const question = (page: Page, name: string) => page.getByRole('heading', { name, exact: true })
const skips = async (page: Page) =>
  Object.fromEntries((await idb(page, 'tasks')).map(t => [t.title, t.skips]))

test('open to Start takes 4 taps with a check-in', async ({ page }) => {
  await openNow(page, list)
  await button(page, 'OK').click()
  await button(page, 'Fine').click()
  await button(page, '20 minutes').click()
  await startLit(page).click()
  await expect(button(page, 'Done')).toBeVisible()
  await expect(page.getByRole('heading', { level: 1 })).toHaveText('Refill meds')
})

test('and 2 taps without one', async ({ page }) => {
  await openNow(page, list)
  await button(page, 'Just pick something').click()
  await startLit(page).click()
  await expect(button(page, 'Done')).toBeVisible()
})

test('one question at a time, and focus follows the keyboard to the next', async ({ page }) => {
  await openNow(page, list)
  await button(page, 'Flat').focus()
  await page.keyboard.press('Enter')
  await expect(question(page, "How's your head?")).toBeFocused()
  await expect(question(page, "How's your energy?")).toHaveCount(0)
  await button(page, 'Low').click()
  await expect(question(page, 'How long have you got?')).toBeVisible()
  await button(page, '5 minutes').click()
  await expect(door(page).getByRole('heading', { name: 'Refill meds' })).toBeFocused()
})

test('two suggestions, and a deadline that did not make the picks', async ({ page }) => {
  await openNow(page, list)
  await button(page, 'Just pick something').click()
  await expect(door(page)).toContainText('Refill meds')
  await expect(door(page)).toContainText('5 minutes, easy')
  await expect(page.locator('.second')).toContainText('Or something bigger')
  await expect(page.locator('.second')).toContainText('Email landlord')
  await expect(page.getByText('Due today: Pay rent')).toBeVisible()
})

test('answers last 3 hours, and the screen never changes by itself', async ({ page }) => {
  await openNow(page, list)
  await button(page, 'Just pick something').click()
  await expect(startLit(page)).toBeVisible()
  await page.reload()
  await expect(startLit(page)).toBeVisible()

  await page.clock.runFor('03:05:00')
  await expect(startLit(page)).toBeVisible()
  await comeBack(page)
  await expect(question(page, "How's your energy?")).toBeVisible()
})

test('answers end when the day turns over at 4 am', async ({ page }) => {
  await openNow(page, list, '2026-12-08T03:00')
  await button(page, 'Just pick something').click()
  await expect(startLit(page)).toBeVisible()
  await page.clock.setSystemTime(la('2026-12-08T04:01'))
  await page.reload()
  await expect(question(page, "How's your energy?")).toBeVisible()
})

test('Something else passes both, then Start again asks the questions again', async ({ page }) => {
  await openNow(page, list)
  await button(page, 'Just pick something').click()
  await button(page, 'Something else').click()
  await expect(door(page)).toContainText('Pay rent')
  await expect(door(page)).toContainText('Just 5 minutes of it')
  await button(page, 'Something else').click()
  await expect(door(page)).toContainText("That's everything. Start again, or rest.")
  await expect(page.getByText('Due today: Pay rent')).toBeVisible()
  expect(await skips(page)).toEqual({ 'Refill meds': 1, 'Email landlord': 1, 'Pay rent': 1 })

  await button(page, 'Start again').click()
  await expect(question(page, "How's your energy?")).toBeVisible()
  await button(page, 'Just pick something').click()
  await button(page, 'Something else').click()
  await expect(door(page)).toContainText('Pay rent')
  expect(await skips(page)).toEqual({ 'Refill meds': 1, 'Email landlord': 1, 'Pay rent': 1 })
})

test('a rest day shows only what is due today, and Undo ends it', async ({ page }) => {
  await openNow(page, list)
  await button(page, 'Just pick something').click()
  await button(page, 'Rest today').click()
  await expect(page.getByText('Resting today.')).toBeVisible()
  await expect(door(page)).toContainText('Pay rent')
  await expect(page.getByText('Refill meds')).toHaveCount(0)
  await page.reload()
  await expect(page.getByText('Resting today.')).toBeVisible()
  await button(page, 'Undo').click()
  await expect(door(page)).toContainText('Refill meds')
})

test('a rest day with nothing due lights nothing, and ends with the day', async ({ page }) => {
  await openNow(page, [task(1, { title: 'Return shoes' })])
  await button(page, 'Just pick something').click()
  await button(page, 'Rest today').click()
  await expect(page.getByText('Resting today.')).toBeVisible()
  await expect(page.getByRole('button', { name: 'Start' })).toHaveCount(0)
  expect(await litCount(page)).toBe(0)

  await page.clock.setSystemTime(la('2026-12-09T09:00'))
  await page.reload()
  await expect(question(page, "How's your energy?")).toBeVisible()
})

test('a list that is all put off comes back tomorrow', async ({ page }) => {
  await openNow(page, [task(1, { title: 'Return shoes', hidden_until: '2026-12-09' })])
  await expect(page.getByText("That's everything for today.")).toBeVisible()
  await page.clock.setSystemTime(la('2026-12-09T09:00'))
  await page.reload()
  await expect(question(page, "How's your energy?")).toBeVisible()
})

test('typing lights Add, and the door steps back', async ({ page }) => {
  await openNow(page, list)
  await button(page, 'Just pick something').click()
  await expect(startLit(page)).toBeVisible()
  expect(await litCount(page)).toBe(1)
  await captureField(page).fill('Book dentist')
  await expect(door(page)).toHaveAttribute('data-dim', 'true')
  expect(await litCount(page)).toBe(1)
  await captureField(page).fill('')
  await expect(door(page)).not.toHaveAttribute('data-dim')
})

test('in airplane mode: check in, avoid, start, finish and rest', async ({ page, context }) => {
  await openNow(page, list)
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await context.setOffline(true)
  await page.reload()
  await button(page, 'Just pick something').click()
  await button(page, 'Avoiding something?').click()
  await button(page, 'Pay rent').click()
  await startLit(page).click()
  await button(page, 'Done').click()
  await expect(page.getByText('Done today: 1')).toBeVisible()
  await button(page, 'Rest today').click()
  await expect(page.getByText('Resting today.')).toBeVisible()
  await context.setOffline(false)
})
