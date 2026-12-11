import { expect, test, type Page } from '@playwright/test'
import { button, door, finishLit, openNow } from './helpers.ts'
import { idb, task } from './idb.ts'

test.use({ timezoneId: 'America/Los_Angeles' })

const taxes = (o: object = {}) => task(1, { title: 'Taxes', important: true, due_on: '2026-12-09', ...o })
const others = [
  task(2, { title: 'Refill meds', important: true, effort: 1, minutes: 5 }),
  task(3, { title: 'Email landlord', important: true, minutes: 5 }),
  task(4, { title: 'Dishes' }),
  task(5, { title: 'Laundry' }),
]
const offer = (page: Page) => page.getByRole('form', { name: 'Two minutes of Taxes?' })
const row = async (page: Page, title: string) => (await idb(page, 'tasks')).find(t => t.title === title)!

async function avoidTaxes(page: Page, tasks: object[]) {
  await openNow(page, tasks)
  await button(page, 'Just pick something').click()
  await button(page, 'Avoiding something?').click()
  await expect(page.getByRole('heading', { name: 'Which one are you avoiding?' })).toBeVisible()
  await button(page, 'Taxes').click()
  await expect(page.getByText('Leaving alone: Taxes')).toBeVisible()
}

/** The avoided task is not in the lit card, the second suggestion or the due line. */
async function notSuggested(page: Page) {
  await expect(page.locator('.door h2, .second p, p.now-line').filter({ hasText: 'Taxes' })).toHaveCount(0)
}

/** One from Now, and one from List: both count. */
async function twoDone(page: Page) {
  await finishLit(page)
  await page.getByRole('link', { name: 'List' }).click()
  await page.getByRole('checkbox', { name: 'Laundry' }).click()
  await page.getByRole('link', { name: 'Now' }).click()
}

test('the avoided task is never suggested, whatever is passed', async ({ page }) => {
  await avoidTaxes(page, [taxes(), ...others])
  await expect(page.getByText('Leaving alone: Taxes, due tomorrow')).toBeVisible()
  await expect(button(page, 'Avoiding something?')).toHaveCount(0)
  while (await button(page, 'Something else').count()) {
    const before = await door(page).innerText()
    await notSuggested(page)
    await button(page, 'Something else').click()
    await expect(door(page)).not.toHaveText(before, { useInnerText: true })
  }
  await expect(door(page)).toContainText("That's everything.")
  await notSuggested(page)
})

test('a deadline today is said plainly, once', async ({ page }) => {
  await avoidTaxes(page, [taxes({ due_on: '2026-12-08' }), ...others])
  await expect(page.getByText('Leaving alone: Taxes, due today')).toBeVisible()
  await notSuggested(page)
})

test('Undo ends avoid mode', async ({ page }) => {
  await avoidTaxes(page, [taxes(), ...others])
  await button(page, 'Undo').click()
  await expect(page.getByText('Leaving alone')).toHaveCount(0)
  await expect(button(page, 'Avoiding something?')).toBeVisible()
})

test('after two done, one offer of two minutes', async ({ page }) => {
  await avoidTaxes(page, [taxes(), ...others])
  await finishLit(page)
  await expect(offer(page)).toHaveCount(0)
  await page.getByRole('link', { name: 'List' }).click()
  await page.getByRole('checkbox', { name: 'Laundry' }).click()
  await page.getByRole('link', { name: 'Now' }).click()

  await expect(offer(page)).toContainText('Due tomorrow.')
  await notSuggested(page)
  await offer(page).getByRole('textbox', { name: "What's the very first move?" }).fill('open the folder')
  await offer(page).getByRole('button', { name: 'Start' }).click()
  await expect(page.getByText('First: open the folder')).toBeVisible()
  await expect(page.getByRole('progressbar', { name: 'Time' })).toHaveAttribute('aria-valuetext', '0 of 2 minutes')
  expect((await row(page, 'Taxes')).first_step).toBe('open the folder')

  await button(page, 'Stop here').click()
  await expect(page.getByText('Leaving alone: Taxes')).toBeVisible()
  await expect(offer(page)).toHaveCount(0)
})

test('a task with a first step is not asked for one', async ({ page }) => {
  await avoidTaxes(page, [taxes({ first_step: 'find the folder' }), ...others])
  await twoDone(page)
  await expect(offer(page)).toBeVisible()
  await expect(offer(page).getByRole('textbox')).toHaveCount(0)
})

test('Not today on the offer puts the task away, with Undo', async ({ page }) => {
  await avoidTaxes(page, [taxes(), ...others])
  await twoDone(page)
  await offer(page).getByRole('button', { name: 'Not today' }).click()
  await expect(page.getByText('Not today: Taxes')).toBeVisible()
  await expect(offer(page)).toHaveCount(0)
  await expect(page.getByText('Leaving alone')).toHaveCount(0)
  await expect.poll(async () => (await row(page, 'Taxes')).hidden_until).toBe('2026-12-09')

  await button(page, 'Undo').click()
  await expect(offer(page)).toBeVisible()
  expect((await row(page, 'Taxes')).hidden_until).toBeNull()
})

test('the list to avoid from shows five, important first, then the rest', async ({ page }) => {
  await openNow(page, [task(9, { title: 'plain' }), taxes(), ...others, task(6, { title: 'more' })])
  await button(page, 'Just pick something').click()
  await button(page, 'Avoiding something?').click()
  await expect(door(page).getByRole('listitem')).toHaveCount(5)
  await expect(door(page).getByRole('listitem').first()).toHaveText('Taxes')
  await button(page, 'Show 2 more').click()
  await expect(door(page).getByRole('listitem')).toHaveCount(7)
  await button(page, 'Back').click()
  await expect(button(page, 'Avoiding something?')).toBeVisible()
})

test('the Undo line leaves after 4 seconds on a tap', async ({ page }) => {
  await avoidTaxes(page, [taxes(), ...others])
  await twoDone(page)
  await offer(page).getByRole('button', { name: 'Not today' }).click()
  await expect(page.getByText('Not today: Taxes')).toBeVisible()
  await page.clock.runFor(4500)
  await expect(page.getByText('Not today: Taxes')).toHaveCount(0)
})
