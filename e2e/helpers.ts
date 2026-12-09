import { expect, type Page } from '@playwright/test'
import { seed } from './idb.ts'

/** A local time in Los Angeles, in winter. Tests that use it set `timezoneId` to match. */
export const la = (local: string) => new Date(`${local}:00-08:00`)

export const button = (page: Page, name: string) => page.getByRole('button', { name, exact: true })
export const door = (page: Page) => page.locator('.door')
export const startLit = (page: Page) => door(page).getByRole('button', { name: 'Start', exact: true })
export const captureField = (page: Page) => page.getByRole('textbox', { name: "What's on your mind?" })

/** Opens Now at 9 am on Tuesday 8 December, or at `local`, with these tasks. */
export async function openNow(page: Page, tasks: object[], local = '2026-12-08T09:00') {
  await page.clock.install({ time: la(local) })
  await seed(page, '#/now', { tasks })
}

export const comeBack = (page: Page) => page.evaluate(() => window.dispatchEvent(new Event('focus')))

/** Start the lit task and finish it. */
export async function finishLit(page: Page) {
  const title = await door(page).getByRole('heading').innerText()
  await startLit(page).click()
  await button(page, 'Done').click()
  await expect(page).toHaveURL(/#\/now$/)
  await expect(door(page).getByRole('heading', { name: title, exact: true })).toHaveCount(0)
}
