// What a screen reader or keyboard user meets that axe can't see: where focus goes, what is said,
// and whether the main path works without a pointer. VoiceOver itself still needs a real iPhone.
import { expect, test, type Page } from '@playwright/test'
import { expectNoAxe } from './axe.ts'
import { button, captureField, door, la, openNow } from './helpers.ts'
import { open, task } from './idb.ts'

test.use({ timezoneId: 'America/Los_Angeles' })

const focused = (page: Page) => page.evaluate(() => {
  const el = document.activeElement
  return el ? `${el.tagName.toLowerCase()} ${el.textContent?.trim().slice(0, 40)}` : ''
})
/** Moves focus to it and presses a key, as a keyboard or switch user would. */
const press = async (page: Page, locator: ReturnType<Page['locator']>, key = 'Enter') => {
  await locator.focus()
  await page.keyboard.press(key)
}

test('keyboard only: add, Start and Done, with focus landing where the next step is', async ({ page }) => {
  await openNow(page, [task(1, { title: 'Refill meds', effort: 1, minutes: 5 })])
  await captureField(page).focus()
  await page.keyboard.type('email landlord')
  await page.keyboard.press('Enter')
  await expect(page.getByText('Saved. email landlord')).toBeAttached()
  await expect(captureField(page)).toBeFocused()

  await press(page, button(page, 'Just pick something'))
  await expect(door(page).getByRole('heading')).toBeFocused()
  await press(page, door(page).getByRole('button', { name: 'Start' }))
  await expect(page).toHaveURL(/#\/doing$/)
  await expect(page.getByRole('heading', { level: 1 })).toBeFocused()
  await expect(page).toHaveTitle('Doing · Sidedoor')

  await press(page, button(page, 'Done'))
  await expect(page).toHaveURL(/#\/now$/)
  await expect(page.getByRole('status').filter({ hasText: 'Done.' })).toBeAttached()
  await expect(door(page).getByRole('heading')).toBeFocused()
  expect(await focused(page)).toContain('email landlord')
  await expect(page.getByText('Done today: 1')).toBeVisible()
})

test('moving between screens puts focus on the new screen and names it in the title', async ({ page }) => {
  await open(page, '#/now')
  await expect(page).toHaveTitle('Now · Sidedoor')
  await press(page, page.getByRole('link', { name: 'List' }))
  await expect(page.getByRole('heading', { level: 1, name: 'List' })).toBeFocused()
  await expect(page).toHaveTitle('List · Sidedoor')
  await press(page, page.getByRole('link', { name: 'Settings' }))
  await expect(page.getByRole('heading', { level: 1, name: 'Settings' })).toBeFocused()
  await press(page, page.getByRole('link', { name: 'Back', exact: true }))
  await expect(page.getByRole('heading', { level: 1, name: 'List' })).toBeFocused()
})

test('the avoid list\'s Back returns focus to the lit task', async ({ page }) => {
  await openNow(page, [task(1, { title: 'Taxes', important: true }), task(2, { title: 'Dishes' })])
  await button(page, 'Just pick something').click()
  await press(page, button(page, 'Avoiding something?'))
  await expect(page.getByRole('heading', { name: 'Which one are you avoiding?' })).toBeFocused()
  await press(page, button(page, 'Back'))
  await expect(door(page).getByRole('heading')).toBeFocused()
})

test('a finished row leaving the list does not drop focus to the top of the page', async ({ page }) => {
  await openNow(page, [task(1, { title: 'one' }), task(2, { title: 'two' })])
  await page.getByRole('link', { name: 'List' }).click()
  await press(page, page.getByRole('checkbox', { name: 'one' }), ' ')
  await page.clock.runFor(4500)
  await expect(page.getByRole('checkbox', { name: 'one' })).toHaveCount(0)
  await expect.poll(() => focused(page)).toMatch(/^(input|button|h2)/)
})

test('a first-time user gets from a fresh open to their first Done with nothing but named controls', async ({ page }) => {
  await page.clock.install({ time: la('2026-12-08T09:00') })
  await page.goto('#/now')
  await expect(page.getByRole('heading', { name: "What's one thing on your mind?" })).toBeVisible()
  await captureField(page).fill('return shoes')
  await button(page, 'Add').click()
  await expect(page.getByRole('heading', { name: 'Want any of these to come back by themselves?' })).toBeFocused()
  await button(page, 'Skip').click()
  await expect(page).toHaveURL(/#\/now$/)
  await button(page, 'OK').click()
  await button(page, 'Fine').click()
  await button(page, '20 minutes').click()
  await door(page).getByRole('button', { name: 'Start' }).click()
  await button(page, 'Done').click()
  await expect(page.getByText('Done today: 1')).toBeVisible()
  await expectNoAxe(page, 'after the first Done')
})

async function doneWithTheClockStill(page: Page) {
  await openNow(page, [task(1, { title: 'Refill meds' })])
  await button(page, 'Just pick something').click()
  await door(page).getByRole('button', { name: 'Start' }).click()
  // Doing finishes loading first: its first read needs a moment of the clock that is about to stop.
  await expect(button(page, 'Done')).toBeVisible()
  await page.clock.pauseAt(la('2026-12-08T09:05'))
  await button(page, 'Done').click()
}

test('Done moves for 200ms, then leaves', async ({ page }) => {
  await doneWithTheClockStill(page)
  await page.waitForTimeout(300)
  await expect(page).toHaveURL(/#\/doing$/)
  await page.clock.runFor(200)
  await expect(page).toHaveURL(/#\/now$/)
})

test.describe('with reduced motion', () => {
  test.use({ reducedMotion: 'reduce' })

  test('Done leaves at once', async ({ page }) => {
    await doneWithTheClockStill(page)
    // The clock is held still, so only a move with no wait at all gets back to Now.
    await expect(page).toHaveURL(/#\/now$/)
  })
})
