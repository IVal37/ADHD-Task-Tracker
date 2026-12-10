import { expect, test, type Page } from '@playwright/test'
import { idb, open, repeat, seed, task } from './idb.ts'
import { litCount } from './lit.ts'

test.use({ timezoneId: 'America/Los_Angeles' })

const band = (page: Page, name: string) => page.locator('section.band').filter({ has: page.getByRole('heading', { name }) })
const box = (page: Page, name: string) => page.getByRole('checkbox', { name, exact: true })
const title = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
const undo = (page: Page) => page.getByRole('button', { name: 'Undo' })
const row = async (page: Page, name: string) => (await idb(page, 'tasks')).find(t => t.title === name && !t.deleted_at)!
const choice = (page: Page, group: string, name: string) =>
  page.getByRole('group', { name: group, exact: true }).getByRole('button', { name, exact: true })

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-07T09:00:00-08:00') })
  await open(page, '#/now')
})

test('100 tasks show at most 20 rows at rest', async ({ page }) => {
  const repeats = [
    ...Array.from({ length: 25 }, (_, i) => repeat(i)),
    ...Array.from({ length: 25 }, (_, i) => repeat(100 + i, { freq: 'weekly', weekdays: [1] })),
    ...Array.from({ length: 25 }, (_, i) => repeat(200 + i, { freq: 'monthly', month_day: 7 })),
  ]
  const tasks = Array.from({ length: 25 }, (_, i) => task(i))
  await seed(page, '#/list', { repeats, tasks })
  await expect(page.getByRole('button', { name: 'Show 20 more' })).toHaveCount(4)
  await expect(page.getByRole('checkbox')).toHaveCount(20)
  await band(page, 'One time').getByRole('button', { name: 'Show 20 more' }).click()
  await expect(band(page, 'One time').getByRole('checkbox')).toHaveCount(25)
  await band(page, 'One time').getByRole('button', { name: 'Show fewer' }).click()
  await expect(page.getByRole('checkbox')).toHaveCount(20)
})

test('sections keep their order, with a line when empty', async ({ page }) => {
  await page.goto('#/list')
  await expect(page.getByRole('heading', { level: 2 })).toHaveText([/Daily/, /Weekly/, /Monthly/, /One time/])
  for (const line of ['Nothing left today', 'Nothing left this week', 'Nothing left this month', 'Nothing here yet']) {
    await expect(page.getByText(line)).toBeVisible()
  }
  expect(await litCount(page)).toBe(0)
})

test('custom intervals land by length', async ({ page }) => {
  await seed(page, '#/list', { repeats: [6, 7, 28].map(n => repeat(n, { title: `every ${n}`, freq: 'interval', interval_days: n })) })
  await expect(band(page, 'Daily').getByRole('checkbox', { name: 'every 6' })).toBeVisible()
  await expect(band(page, 'Weekly').getByRole('checkbox', { name: 'every 7' })).toBeVisible()
  await expect(band(page, 'Monthly').getByRole('checkbox', { name: 'every 28' })).toBeVisible()
})

test('Done stays 4 seconds with Undo, then leaves', async ({ page }) => {
  await seed(page, '#/list', { tasks: [task(1, { title: 'return shoes' })] })
  await box(page, 'return shoes').click()
  await expect(box(page, 'return shoes')).toBeChecked()
  await expect(page.getByRole('button', { name: 'Done today: 1' })).toBeVisible()
  await undo(page).click()
  await expect(box(page, 'return shoes')).not.toBeChecked()
  await expect(page.getByRole('button', { name: /Done today/ })).toHaveCount(0)

  await box(page, 'return shoes').click()
  await page.clock.runFor(3000)
  await expect(box(page, 'return shoes')).toBeVisible()
  await page.clock.runFor(1500)
  await expect(box(page, 'return shoes')).toHaveCount(0)
})

test('a missed Done can be unticked from Done today', async ({ page }) => {
  await seed(page, '#/list', { tasks: [task(1, { title: 'return shoes' })] })
  await box(page, 'return shoes').click()
  await page.clock.runFor(4500)
  await page.getByRole('button', { name: 'Done today: 1' }).click()
  await box(page, 'return shoes').click()
  await expect(band(page, 'One time').getByRole('checkbox', { name: 'return shoes' })).not.toBeChecked()
  expect(await row(page, 'return shoes')).toMatchObject({ status: 'open', done_at: null })
})

test('keyboard only: Space finishes, the row waits while focused, and Undo works', async ({ page }) => {
  await seed(page, '#/list', { tasks: [task(1, { title: 'return shoes' })] })
  await band(page, 'One time').getByRole('heading').getByRole('button').focus()
  await page.keyboard.press('Tab')
  await expect(box(page, 'return shoes')).toBeFocused()
  await page.keyboard.press('Space')
  await page.clock.runFor(10_000)
  await expect(box(page, 'return shoes')).toBeChecked()
  await page.keyboard.press('Tab')
  await expect(undo(page)).toBeFocused()
  await page.keyboard.press('Enter')
  await expect(box(page, 'return shoes')).not.toBeChecked()
})

test('a folded section stays folded', async ({ page }) => {
  await seed(page, '#/list', { tasks: [task(1)] })
  const heading = band(page, 'One time').getByRole('heading').getByRole('button')
  await heading.click()
  await expect(box(page, 'task 1')).toHaveCount(0)
  await page.reload()
  await expect(heading).toHaveAttribute('aria-expanded', 'false')
  await expect(box(page, 'task 1')).toHaveCount(0)
})

test('the row opens in place, one at a time, and every field is saved', async ({ page }) => {
  await seed(page, '#/list', { tasks: [task(1, { title: 'first' }), task(2, { title: 'second' })] })
  await title(page, 'first').click()
  await title(page, 'second').click()
  await expect(page.getByRole('textbox', { name: 'First step' })).toHaveCount(1)
  await expect(title(page, 'first')).toHaveAttribute('aria-expanded', 'false')
  await expect(page.locator('.editor [aria-pressed="true"]')).toHaveText(['One time']) // unset shows as unset

  await page.getByRole('textbox', { name: 'First step' }).fill('find the box')
  await page.getByRole('textbox', { name: 'First step' }).press('Enter')
  await choice(page, 'Time', '5 minutes').click()
  await choice(page, 'Effort', 'Hard').click()
  await page.getByRole('button', { name: 'Important' }).click()
  await page.getByLabel('Due date').fill('2026-12-09')
  await expect.poll(() => row(page, 'second')).toMatchObject(
    { first_step: 'find the box', minutes: 5, effort: 3, important: true, due_on: '2026-12-09' })
  await expect(page.getByText('Keep this for next time?')).toHaveCount(0)
  await expect(page.getByText('Make it smaller, or let it go?')).toHaveCount(0)
})

test('Not today hides until tomorrow and counts a pass', async ({ page }) => {
  await seed(page, '#/list', { tasks: [task(1, { title: 'return shoes' })] })
  await title(page, 'return shoes').click()
  await page.getByRole('button', { name: 'Not today' }).click()
  await expect.poll(() => row(page, 'return shoes')).toMatchObject({ hidden_until: '2026-12-08', skips: 1 })
  await page.clock.runFor(4500)
  await expect(box(page, 'return shoes')).toHaveCount(0)
  await page.clock.setSystemTime(new Date('2026-12-08T09:00:00-08:00'))
  await page.reload()
  await expect(box(page, 'return shoes')).toBeVisible()
})

test('Not needed drops the task, and Undo brings it back', async ({ page }) => {
  await seed(page, '#/list', { tasks: [task(1, { title: 'return shoes' })] })
  await title(page, 'return shoes').click()
  await page.getByRole('button', { name: 'Not needed' }).click()
  await expect.poll(async () => (await row(page, 'return shoes')).status).toBe('dropped')
  await undo(page).click()
  await expect.poll(async () => (await row(page, 'return shoes')).status).toBe('open')
  await expect(box(page, 'return shoes')).toBeEnabled()
})

test('passed over 3 times, the open row asks one quiet question', async ({ page }) => {
  await seed(page, '#/list', { tasks: [task(1, { title: 'taxes', skips: 3 })] })
  await expect(page.getByText('Make it smaller, or let it go?')).toHaveCount(0)
  await title(page, 'taxes').click()
  await expect(page.getByText('Make it smaller, or let it go?')).toBeVisible()
})

test("on a repeat's copy, a change can be kept for next time or not", async ({ page }) => {
  await seed(page, '#/list', { repeats: [repeat(1, { title: 'take meds' })] })
  await title(page, 'take meds').click()
  await expect(page.getByText('Every day')).toBeVisible()
  await expect(page.getByLabel('Due date')).toHaveCount(0)
  const rule = async () => (await idb(page, 'repeats'))[0]

  await choice(page, 'Effort', 'Easy').click()
  await page.getByRole('button', { name: 'Just this one' }).click()
  await expect(page.getByText('Keep this for next time?')).toHaveCount(0)
  expect(await rule()).toMatchObject({ effort: null })

  await choice(page, 'Time', '5 minutes').click()
  await page.getByRole('button', { name: 'Every time' }).click()
  await expect.poll(rule).toMatchObject({ minutes: 5, effort: null })
})

test('a one-time task can become a repeat from its row, with Undo', async ({ page }) => {
  await seed(page, '#/list', { tasks: [task(1, { title: 'stretch' })] })
  await title(page, 'stretch').click()
  await choice(page, 'Repeat', 'Weekly').click()
  await expect(band(page, 'Weekly').getByRole('checkbox', { name: 'stretch' })).toBeEnabled()
  await undo(page).click()
  await expect(band(page, 'Weekly').getByRole('checkbox')).toHaveCount(0)
  await expect(band(page, 'One time').getByRole('checkbox', { name: 'stretch' })).toBeEnabled()
  expect(await row(page, 'stretch')).toMatchObject({ id: task(1).id, repeat_id: null, due_on: null })
})

test('rows say when, without ever saying late', async ({ page }) => {
  await seed(page, '#/list', {
    repeats: [repeat(1, { title: 'trash', freq: 'weekly', weekdays: [4], starts_on: '2026-12-03' })],
    tasks: [task(1, { title: 'old', due_on: '2026-11-01' }), task(2, { title: 'soon', due_on: '2026-12-08' })],
  })
  await expect(band(page, 'Weekly')).toContainText('until Wed')
  await expect(band(page, 'One time')).toContainText('today')
  await expect(band(page, 'One time')).toContainText('tomorrow')
  await expect(page.locator('main')).not.toContainText(/overdue|late/i)
})

test('opening a low row brings its whole editor above the capture bar', async ({ page }) => {
  await seed(page, '#/list', { tasks: Array.from({ length: 5 }, (_, i) => task(i)) })
  await title(page, 'task 4').click()
  const bottom = (selector: string) => page.locator(selector).evaluate(el => el.getBoundingClientRect().bottom)
  const footTop = await page.locator('.foot').evaluate(el => el.getBoundingClientRect().top)
  expect(await bottom('.editor')).toBeLessThanOrEqual(footTop + 1)
})

test('a due date can be typed with the keyboard', async ({ page }) => {
  await seed(page, '#/list', { tasks: [task(1, { title: 'first', due_on: '2026-12-20' }), task(2, { title: 'second' })] })
  await title(page, 'second').click()
  await page.getByLabel('Due date').focus()
  await page.keyboard.type('12092026')
  await expect.poll(async () => (await row(page, 'second')).due_on).toBe('2026-12-09')
})

test("on a repeat's copy, Not today still works straight after typing a first step", async ({ page }) => {
  await seed(page, '#/list', { repeats: [repeat(1, { title: 'take meds' })] })
  await title(page, 'take meds').click()
  await page.getByRole('textbox', { name: 'First step' }).fill('fill a glass')
  await page.getByRole('button', { name: 'Not today' }).click()
  await expect.poll(() => row(page, 'take meds')).toMatchObject({ first_step: 'fill a glass', hidden_until: '2026-12-08' })
})
