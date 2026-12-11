// What the user sees when something goes wrong: always a plain line, never red, never a pile-up.
import { expect, test, type Page } from '@playwright/test'
import { expectNoAxe } from './axe.ts'
import { button, captureField } from './helpers.ts'
import { databaseReady, idb, open, seed, task } from './idb.ts'
import { litCount } from './lit.ts'
import { fakeSupabase, signIn } from './supabase.ts'

const couldntSave = (page: Page) => page.getByText("Couldn't save that. Try again.")

test('a browser that won\'t store anything gets one plain screen', async ({ page }) => {
  await page.addInitScript(() => {
    IDBFactory.prototype.open = () => { throw new DOMException('The operation is insecure.', 'SecurityError') }
  })
  await page.goto('#/now')
  await expect(page.getByRole('heading', { name: "Sidedoor can't save on this browser right now" })).toBeVisible()
  await expect(page.getByText('In a private window, open it in a normal one.')).toBeVisible()
  expect(await litCount(page)).toBe(0)
  await expectNoAxe(page, 'storage blocked')
})

test('a screen that breaks says so, with Reload, and the tasks are still there', async ({ page }) => {
  await seed(page, '#/now', { tasks: [task(1, { title: 'return shoes' })] })
  await idb(page, 'settings', { key: 'folded', value: 5 }) // not a list, so List can't draw
  await page.goto('#/list')
  await page.reload()
  await expect(page.getByRole('heading', { name: "Something didn't load" })).toBeVisible()
  await expectNoAxe(page, 'crash')
  await idb(page, 'settings', { key: 'folded', value: [] })
  await button(page, 'Reload').click()
  await expect(page.getByRole('checkbox', { name: 'return shoes' })).toBeVisible()
})

/** From `failWrites()` on, every write to the database fails, as when the phone is out of space. */
async function writesCanFail(page: Page) {
  await page.addInitScript(() => {
    const fail = () => (window as unknown as { failWrites?: boolean }).failWrites
    const quota = () => new DOMException('Quota', 'QuotaExceededError')
    for (const name of ['put', 'add'] as const) {
      const real = IDBObjectStore.prototype[name]
      IDBObjectStore.prototype[name] = function (this: IDBObjectStore, ...args: Parameters<typeof real>) {
        if (fail()) throw quota()
        return real.apply(this, args)
      }
    }
    const update = IDBCursor.prototype.update
    IDBCursor.prototype.update = function (this: IDBCursor, value: unknown) {
      if (fail()) throw quota()
      return update.call(this, value)
    }
  })
}
const failWrites = (page: Page) => page.evaluate(() => { (window as unknown as { failWrites: boolean }).failWrites = true })

test('a save that doesn\'t go through says so once, keeps the words, and clears on the next screen', async ({ page }) => {
  await writesCanFail(page)
  await open(page, '#/list')
  await databaseReady(page)
  await failWrites(page)
  await captureField(page).fill('return shoes')
  await button(page, 'Add').click()
  await expect(couldntSave(page)).toBeVisible()
  await expect(captureField(page)).toHaveValue('return shoes')
  await captureField(page).press('Enter')
  await expect(couldntSave(page)).toHaveCount(1)
  await page.getByRole('link', { name: 'Now' }).click()
  await expect(couldntSave(page)).toHaveCount(0)
})

test('Done that can\'t be saved stays on Doing, and says so', async ({ page }) => {
  await writesCanFail(page)
  await seed(page, '#/now', { tasks: [task(1, { title: 'Refill meds' })] })
  await button(page, 'Just pick something').click()
  await page.locator('.door').getByRole('button', { name: 'Start' }).click()
  await expect(page).toHaveURL(/#\/doing$/)
  await failWrites(page)
  await button(page, 'Done').click()
  await expect(couldntSave(page)).toBeVisible()
  await page.waitForTimeout(400)
  await expect(page).toHaveURL(/#\/doing$/)
  await expect(button(page, 'Done')).toBeEnabled()
})

test.describe('signed in', () => {
  test.use({ serviceWorkers: 'block' })

  test('Account says when the phone is offline', async ({ page, context }) => {
    await fakeSupabase(page)
    await open(page, '#/settings')
    await signIn(page)
    await context.setOffline(true)
    await expect(page.getByText("Offline. Changes sync when you're back online.")).toBeVisible()
    await context.setOffline(false)
    await expect(page.getByText('Everything is synced.')).toBeVisible()
  })
})
