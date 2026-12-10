import { expect, test, type Page } from '@playwright/test'
import { idb, open, repeat, seed } from './idb.ts'
import { litCount } from './lit.ts'

test.use({ timezoneId: 'America/Los_Angeles' })

/** A local time in Los Angeles, in winter. */
const la = (local: string) => new Date(`${local}:00-08:00`)

async function start(page: Page, local: string, hash: string, rules: object[]) {
  await page.clock.install({ time: la(local) })
  await seed(page, hash, { repeats: rules })
}
async function openAt(page: Page, local: string) {
  await page.clock.setSystemTime(la(local))
  await page.reload()
}

const days = async (page: Page, status: string) =>
  (await idb(page, 'tasks')).filter(t => t.status === status && !t.deleted_at).map(t => t.period_start).sort()
const openCopy = async (page: Page) => (await idb(page, 'tasks')).find(t => t.status === 'open' && !t.deleted_at)
const rule = async (page: Page) => (await idb(page, 'repeats'))[0]

const row = (page: Page, name: string) => page.locator('.rule-row').filter({ hasText: name })
const choice = (page: Page, group: string, name: string) =>
  page.getByRole('group', { name: group, exact: true }).getByRole('button', { name, exact: true })
const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })

const trash = repeat(1, { title: 'trash', freq: 'weekly', weekdays: [4], starts_on: '2026-12-03' })

test('weekly: appears on its day, and at 1 am it is still the day before', async ({ page }) => {
  await start(page, '2026-12-09T09:00', '#/list', [trash])
  await expect(page.getByRole('checkbox', { name: 'trash' })).toBeVisible()
  expect(await days(page, 'open')).toEqual(['2026-12-03'])

  await openAt(page, '2026-12-10T01:00')
  await expect(page.getByRole('checkbox', { name: 'trash' })).toBeVisible()
  expect(await days(page, 'open')).toEqual(['2026-12-03'])

  await openAt(page, '2026-12-10T04:00')
  await expect.poll(() => days(page, 'open')).toEqual(['2026-12-10'])
  expect(await days(page, 'lapsed')).toEqual(['2026-12-03'])
})

test('monthly on the 31st: the last day of short months', async ({ page }) => {
  await start(page, '2026-11-30T09:00', '#/list', [repeat(1, { freq: 'monthly', month_day: 31, starts_on: '2026-11-30' })])
  await expect.poll(() => days(page, 'open')).toEqual(['2026-11-30'])

  await openAt(page, '2026-12-31T09:00')
  await expect.poll(() => days(page, 'open')).toEqual(['2026-12-31'])
  await openAt(page, '2027-01-31T01:00')
  await expect(page.getByRole('checkbox')).toHaveCount(1)
  expect(await days(page, 'open')).toEqual(['2026-12-31'])
  await openAt(page, '2027-01-31T04:00')
  await expect.poll(() => days(page, 'open')).toEqual(['2027-01-31'])
  expect(await days(page, 'lapsed')).toEqual(['2026-11-30', '2026-12-31'])
})

test('every 3 days: stays three days, then the next one', async ({ page }) => {
  await start(page, '2026-12-07T09:00', '#/list', [repeat(1, { freq: 'interval', interval_days: 3 })])
  await expect.poll(() => days(page, 'open')).toEqual(['2026-12-07'])
  await openAt(page, '2026-12-10T01:00')
  await expect(page.getByRole('checkbox')).toHaveCount(1)
  expect(await days(page, 'open')).toEqual(['2026-12-07'])
  await openAt(page, '2026-12-10T04:00')
  await expect.poll(() => days(page, 'open')).toEqual(['2026-12-10'])
  expect(await days(page, 'lapsed')).toEqual(['2026-12-07'])
})

test('weekdays: nothing at the weekend, and back on Monday', async ({ page }) => {
  await start(page, '2026-12-11T09:00', '#/list', [repeat(1, { weekdays: [1, 2, 3, 4, 5] })])
  await expect.poll(() => days(page, 'open')).toEqual(['2026-12-11'])
  await openAt(page, '2026-12-12T09:00')
  await expect.poll(() => days(page, 'open')).toEqual([])
  await openAt(page, '2026-12-14T09:00')
  await expect.poll(() => days(page, 'open')).toEqual(['2026-12-14'])
})

test('a schedule change cuts the current copy and starts tomorrow', async ({ page }) => {
  await start(page, '2026-12-08T09:00', '#/repeats', [trash])
  await row(page, 'trash').click()
  await choice(page, 'How often', 'Daily').click()
  await expect(page.getByRole('status').filter({ hasText: 'Next one: Wednesday, Dec 9' })).toBeVisible()
  await expect.poll(async () => (await openCopy(page))?.expires_on).toBe('2026-12-08')
  await expect(row(page, 'trash')).toContainText('Every day')

  await openAt(page, '2026-12-09T09:00')
  await expect.poll(() => days(page, 'open')).toEqual(['2026-12-09'])
  expect(await days(page, 'lapsed')).toEqual(['2026-12-03'])
})

test('choosing the first schedule again puts everything back, and the row stays put', async ({ page }) => {
  await start(page, '2026-12-08T09:00', '#/repeats', [trash])
  await row(page, 'trash').click()
  await choice(page, 'How often', 'Daily').click()
  await expect.poll(async () => (await openCopy(page))?.expires_on).toBe('2026-12-08')
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Weekly'])
  await choice(page, 'How often', 'Weekly').click()
  await expect.poll(async () => (await openCopy(page))?.expires_on).toBe('2026-12-09')
  expect(await rule(page)).toMatchObject({ freq: 'weekly', weekdays: [4], starts_on: '2026-12-03' })
  expect(await idb(page, 'tasks')).toHaveLength(1)
})

test('at 1 am, "tomorrow" is the morning that is about to start', async ({ page }) => {
  await start(page, '2026-12-10T01:00', '#/repeats', [repeat(1, { title: 'bins' })])
  await row(page, 'bins').click()
  await choice(page, 'How often', 'Weekly').click()
  await choice(page, 'Which day', 'Thu').click()
  await expect.poll(async () => (await rule(page)).starts_on).toBe('2026-12-10')
  await openAt(page, '2026-12-10T04:00')
  await expect.poll(() => days(page, 'open')).toEqual(['2026-12-10'])
})

test('a longer gap counts from the last copy', async ({ page }) => {
  await start(page, '2026-12-07T09:00', '#/repeats', [repeat(1, { title: 'plants', freq: 'interval', interval_days: 3 })])
  await row(page, 'plants').click()
  const field = page.getByRole('spinbutton', { name: 'Every how many days' })
  await field.fill('5')
  await field.press('Enter')
  await expect.poll(() => rule(page)).toMatchObject({ interval_days: 5, starts_on: '2026-12-12' })
  await expect(field).toBeFocused()
})

test('days and the day of the month can be chosen', async ({ page }) => {
  await start(page, '2026-12-07T09:00', '#/repeats', [repeat(1, { title: 'gym' })])
  await row(page, 'gym').click()
  await choice(page, 'Which days', 'Sat').click()
  await choice(page, 'Which days', 'Sun').click()
  await expect(row(page, 'gym')).toContainText('Weekdays')
  await choice(page, 'How often', 'Monthly').click()
  await page.getByRole('combobox', { name: 'Day of the month' }).selectOption('31')
  await expect(row(page, 'gym')).toContainText('Monthly on the 31st')
  await expect(page.getByText('In shorter months, the last day.')).toBeVisible()
})

test('pause takes the copy off the list, and resume brings the same one back', async ({ page }) => {
  await start(page, '2026-12-07T09:00', '#/repeats', [trash])
  await expect.poll(() => days(page, 'open')).toEqual(['2026-12-03'])
  const id = (await openCopy(page))!.id
  await row(page, 'trash').click()
  await button(page, 'Pause').click()
  await expect(row(page, 'trash')).toContainText('Every Thursday. Paused.')
  await expect.poll(() => days(page, 'open')).toEqual([])

  await openAt(page, '2026-12-08T09:00')
  await page.goto('#/list')
  await expect(page.getByText('Nothing left this week')).toBeVisible()
  await page.goto('#/repeats')
  await row(page, 'trash').click()
  await button(page, 'Resume').click()
  await expect.poll(async () => (await openCopy(page))?.id).toBe(id)
  await page.goto('#/list')
  await expect(page.getByRole('checkbox', { name: 'trash' })).toBeVisible()
})

test('a paused repeat stays away through a new period', async ({ page }) => {
  await start(page, '2026-12-07T09:00', '#/list', [{ ...trash, paused: true }])
  await openAt(page, '2026-12-10T09:00')
  await expect(page.getByText('Nothing left this week')).toBeVisible()
  expect(await idb(page, 'tasks')).toHaveLength(0)
})

test('delete offers Undo for 4 seconds', async ({ page }) => {
  await start(page, '2026-12-07T09:00', '#/repeats', [trash])
  await expect.poll(() => days(page, 'open')).toHaveLength(1)
  await row(page, 'trash').click()
  await button(page, 'Delete').click()
  await expect.poll(() => days(page, 'open')).toEqual([])
  await button(page, 'Undo').click()
  await expect(row(page, 'trash')).toBeVisible()
  await expect.poll(() => days(page, 'open')).toEqual(['2026-12-03'])

  await row(page, 'trash').click()
  await button(page, 'Delete').click()
  await page.mouse.click(5, 5)
  await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur())
  await page.clock.runFor(4500)
  await expect(page.getByText('Nothing repeats yet.')).toBeVisible()
  await page.reload()
  await expect(page.getByText('Nothing repeats yet.')).toBeVisible()
  expect(await days(page, 'open')).toEqual([])
})

test('a new name reaches the copy on the list', async ({ page }) => {
  await start(page, '2026-12-07T09:00', '#/repeats', [trash])
  await row(page, 'trash').click()
  const name = page.getByRole('textbox', { name: 'Name' })
  await name.fill('bins out')
  await name.press('Enter')
  await expect(row(page, 'bins out')).toBeVisible()
  await page.getByRole('link', { name: 'List' }).click()
  await expect(page.getByRole('checkbox', { name: 'bins out' })).toBeVisible()
})

test('rules are grouped in order, with nothing lit', async ({ page }) => {
  await start(page, '2026-12-07T09:00', '#/repeats', [
    repeat(5, { title: 'water', freq: 'interval', interval_days: 3 }),
    repeat(2, { title: 'rent', freq: 'monthly', month_day: 1 }),
    trash,
    repeat(4, { title: 'meds' }),
  ])
  await expect(page.getByRole('heading', { level: 2 })).toHaveText(['Daily', 'Weekly', 'Monthly', 'Custom'])
  await expect(row(page, 'trash')).toContainText('Every Thursday')
  expect(await litCount(page)).toBe(0)
  await row(page, 'meds').click()
  await expect(page.getByRole('textbox', { name: 'Name' })).toBeVisible()
  expect(await litCount(page)).toBe(0)
  const short = await page.evaluate(() =>
    [...document.querySelectorAll('button, a, select, input')]
      .map(el => ({ html: el.outerHTML.slice(0, 80), height: el.getBoundingClientRect().height }))
      .filter(x => x.height > 1 && x.height < 48))
  expect(short).toEqual([])
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth)).toBe(true)
  await page.getByRole('textbox', { name: "What's on your mind?" }).fill('x')
  expect(await litCount(page)).toBe(1)
})

test('an empty screen says how to make one', async ({ page }) => {
  await open(page, '#/repeats')
  await expect(page.getByText('Nothing repeats yet.')).toBeVisible()
  await expect(page.getByText('Add one below and choose Daily, Weekly or Monthly.')).toBeVisible()
})

test('keyboard only: open, change, pause', async ({ page }) => {
  await start(page, '2026-12-07T09:00', '#/repeats', [repeat(1, { title: 'meds' })])
  await row(page, 'meds').focus()
  await page.keyboard.press('Enter')
  await choice(page, 'Which days', 'Mon').focus()
  await page.keyboard.press('Space')
  await expect.poll(async () => (await rule(page)).weekdays).toEqual([0, 2, 3, 4, 5, 6])
  await button(page, 'Pause').focus()
  await page.keyboard.press('Enter')
  await expect(button(page, 'Resume')).toBeFocused()
})

// Set SCREENSHOT_DIR to save phone screenshots in both themes for a visual check.
test('screenshots of Repeats and Settings', async ({ page }, info) => {
  const dir = process.env.SCREENSHOT_DIR
  test.skip(!dir || info.project.name !== 'phone', 'only with SCREENSHOT_DIR, at phone size')
  await start(page, '2026-12-07T09:00', '#/repeats', [
    repeat(3, { title: 'Take meds' }), repeat(2, { title: 'Dishes' }), { ...trash, title: 'Trash' },
    repeat(4, { title: 'Pay rent', freq: 'monthly', month_day: 31 }),
    repeat(5, { title: 'Water plants', freq: 'interval', interval_days: 3, paused: true }),
  ])
  const shot = async (name: string) => {
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      await page.screenshot({ path: `${dir}/${name}-${scheme === 'light' ? 'day' : 'dusk'}.png` })
    }
  }
  await expect(row(page, 'Trash')).toBeVisible()
  await shot('repeats-used')
  await row(page, 'Take meds').click()
  await shot('repeats-daily')
  await choice(page, 'How often', 'Monthly').click()
  await expect(page.getByRole('combobox', { name: 'Day of the month' })).toBeVisible()
  await shot('repeats-monthly')
  await button(page, 'Delete').click()
  await shot('repeats-undo')
  await page.goto('#/settings')
  await expect(page.getByRole('combobox', { name: 'New day starts at' })).toBeVisible()
  await shot('settings-used')
})
