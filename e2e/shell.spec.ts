import { expect, test, type Page } from '@playwright/test'
import { open, repeat, seed, task } from './idb.ts'
import { expectNoAxe } from './axe.ts'
import { litCount } from './lit.ts'

const screens = [
  { hash: '#/now', name: 'Now', tab: 'Now' },
  { hash: '#/list', name: 'List', tab: 'List' },
  { hash: '#/repeats', name: 'Repeats', tab: 'Repeats' },
] as const

test.beforeEach(async ({ page }) => {
  await open(page, '#/now')
})

for (const s of screens) {
  test(`${s.hash} shows ${s.name} and marks its tab`, async ({ page }) => {
    await page.goto(s.hash)
    await expect(page.getByRole('heading', { level: 1, name: s.name, includeHidden: true })).toBeAttached()
    await expect(page.getByRole('navigation', { name: 'Screens' }).getByRole('link')).toHaveText(['Now', 'List', 'Repeats'])
    await expect(page.locator('.tabs [aria-current="page"]')).toHaveText(s.tab)
    expect(await litCount(page), 'nothing is lit at rest').toBe(0)
  })
}

test('tabs switch screens', async ({ page }) => {
  await page.goto('#/now')
  await page.getByRole('link', { name: 'List' }).click()
  await expect(page).toHaveURL(/#\/list$/)
  await page.getByRole('link', { name: 'Repeats' }).click()
  await expect(page).toHaveURL(/#\/repeats$/)
  await expect(page.locator('.tabs [aria-current="page"]')).toHaveText('Repeats')
})

test('Settings is a link on List and Repeats, with a way back', async ({ page }) => {
  for (const hash of ['#/list', '#/repeats']) {
    await page.goto(hash)
    await page.getByRole('link', { name: 'Settings' }).click()
    await expect(page).toHaveURL(/#\/settings$/)
    await expect(page.getByRole('heading', { name: 'Settings' })).toBeVisible()
    await expect(page.locator('.tabs [aria-current="page"]')).toHaveCount(0)
    await page.getByRole('link', { name: 'Back', exact: true }).click()
    await expect(page).toHaveURL(/#\/list$/)
  }
})

test('unknown hashes land on Now', async ({ page }) => {
  await page.goto('#/nowhere')
  await expect(page).toHaveURL(/#\/now$/)
  await expect(page.locator('.tabs [aria-current="page"]')).toHaveText('Now')
})

test('Now shows its empty line', async ({ page }) => {
  await page.goto('#/now')
  await expect(page.getByText("Nothing here yet. Add one thing that's on your mind.")).toBeVisible()
})

test('the manifest opens as an app, and every icon loads', async ({ page, request }) => {
  await page.goto('#/now')
  const href = await page.locator('link[rel="manifest"]').getAttribute('href')
  const url = new URL(href!, page.url()).href
  const manifest = await (await request.get(url)).json()
  expect(manifest.display).toBe('standalone')
  expect(manifest.name).toBe('Sidedoor')
  expect(manifest.icons.map((i: { sizes: string }) => i.sizes)).toEqual(['192x192', '512x512', '512x512'])
  expect(manifest.icons.some((i: { purpose?: string }) => i.purpose === 'maskable')).toBe(true)
  for (const icon of manifest.icons) {
    const res = await request.get(new URL(icon.src, url).href)
    expect(res.status(), icon.src).toBe(200)
  }
  const touch = await page.locator('link[rel="apple-touch-icon"]').getAttribute('href')
  expect((await request.get(new URL(touch!, page.url()).href)).status()).toBe(200)
})

test('the service worker registers and the app opens offline', async ({ page, context }) => {
  await page.goto('#/list')
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  expect(await page.evaluate(() => navigator.serviceWorker.getRegistration().then(r => !!r?.active))).toBe(true)
  await context.setOffline(true)
  await page.reload()
  await expect(page.getByRole('heading', { name: 'List', includeHidden: true })).toBeAttached()
  await context.setOffline(false)
})

test('no text is smaller than 16px', async ({ page }) => {
  for (const hash of ['#/now', '#/list', '#/repeats', '#/settings']) {
    await page.goto(hash)
    const small = await page.evaluate(() =>
      [...document.querySelectorAll('body *')]
        .filter(el => [...el.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.textContent?.trim()))
        .map(el => ({ tag: el.tagName, text: el.textContent?.trim().slice(0, 30), px: parseFloat(getComputedStyle(el).fontSize) }))
        .filter(x => x.px < 16),
    )
    expect(small, hash).toEqual([])
  }
})

test('Dusk follows the system theme', async ({ page }) => {
  const ground = () => page.evaluate(() => getComputedStyle(document.body).backgroundColor)
  await page.emulateMedia({ colorScheme: 'light' })
  await page.goto('#/now')
  const day = await ground()
  await page.emulateMedia({ colorScheme: 'dark' })
  expect(await ground()).not.toBe(day)
})

test('the app fits the screen without sideways scroll', async ({ page }) => {
  for (const hash of ['#/now', '#/list', '#/repeats', '#/settings']) {
    await page.goto(hash)
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), hash).toBe(true)
  }
})

const demo = {
  repeats: [
    repeat(1, { title: 'Take meds' }),
    repeat(2, { title: 'Dishes' }),
    repeat(3, { title: 'Trash', freq: 'weekly', weekdays: [4], starts_on: '2026-12-03' }),
  ],
  tasks: [
    task(1, { title: 'Email landlord', due_on: '2026-12-08' }),
    task(2, { title: 'Return shoes' }),
    task(3, { title: 'Find the warranty for the dishwasher and send it to the building manager', skips: 3 }),
    task(4, { title: 'Refill meds', status: 'done', done_at: '2026-12-07T16:00:00Z' }),
  ],
}

/** List with an open row and the capture choices showing: the busiest Phase 2 state. */
async function busyList(page: Page) {
  await page.clock.install({ time: new Date('2026-12-07T09:00:00-08:00') })
  await seed(page, '#/list', demo)
  await page.getByRole('button', { name: demo.tasks[2].title, exact: true }).click()
  await page.getByRole('textbox', { name: "What's on your mind?" }).fill('Water plants every 3 days')
  await page.getByRole('textbox', { name: "What's on your mind?" }).press('Enter')
  await expect(page.getByRole('group', { name: 'How often' })).toBeVisible()
}

test('a busy List keeps 16px text, 48px buttons and no sideways scroll', async ({ page }) => {
  await busyList(page)
  const problems = await page.evaluate(() => ({
    smallText: [...document.querySelectorAll('body *')]
      .filter(el => [...el.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.textContent?.trim()))
      .filter(el => parseFloat(getComputedStyle(el).fontSize) < 16).map(el => el.textContent),
    shortTargets: [...document.querySelectorAll('button, a, input:not([type="checkbox"]), label.box')]
      .filter(el => el.getBoundingClientRect().height > 1 && el.getBoundingClientRect().height < 48)
      .map(el => el.outerHTML.slice(0, 80)),
    scrolls: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  }))
  expect(problems).toEqual({ smallText: [], shortTargets: [], scrolls: false })
})

// Set SCREENSHOT_DIR to save phone screenshots in both themes for a visual check.
test('screenshots', async ({ page }, info) => {
  const dir = process.env.SCREENSHOT_DIR
  test.skip(!dir || info.project.name !== 'phone', 'only with SCREENSHOT_DIR, at phone size')
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    for (const name of ['now', 'list', 'repeats', 'settings']) {
      await page.goto(`#/${name}`)
      await page.screenshot({ path: `${dir}/${name}-${scheme === 'light' ? 'day' : 'dusk'}.png` })
    }
  }
})

test('screenshots of a used List', async ({ page }, info) => {
  const dir = process.env.SCREENSHOT_DIR
  test.skip(!dir || info.project.name !== 'phone', 'only with SCREENSHOT_DIR, at phone size')
  await page.clock.install({ time: new Date('2026-12-07T09:00:00-08:00') })
  await seed(page, '#/list', demo)
  const shot = async (name: string) => {
    for (const scheme of ['light', 'dark'] as const) {
      await page.emulateMedia({ colorScheme: scheme })
      await page.screenshot({ path: `${dir}/${name}-${scheme === 'light' ? 'day' : 'dusk'}.png` })
    }
  }
  const field = page.getByRole('textbox', { name: "What's on your mind?" })
  await expect(page.getByRole('checkbox', { name: 'Return shoes' })).toBeVisible()
  await shot('list-used')
  await field.fill('Book the dentist')
  await shot('typing')
  await field.press('Enter')
  await expect(page.getByRole('group', { name: 'How often' })).toBeVisible()
  await shot('saved')
  await page.clock.runFor(9000)
  await page.getByRole('button', { name: 'Email landlord', exact: true }).click()
  await shot('editor')
  await page.getByRole('button', { name: 'Email landlord', exact: true }).click()
  await page.getByRole('checkbox', { name: 'Return shoes' }).click()
  await shot('undo')
})

test('the lit counter sees a lit background and a lit border', async ({ page }) => {
  await page.goto('#/now')
  expect(await litCount(page)).toBe(0)
  await page.evaluate(() => {
    const a = document.createElement('div')
    a.style.cssText = 'background: var(--lit); height: 10px'
    const b = document.createElement('div')
    b.style.cssText = 'border: 2px solid var(--lit); height: 10px'
    document.body.append(a, b)
  })
  expect(await litCount(page)).toBe(2)
})

test('About and Privacy are pages of their own, also once the service worker is in charge', async ({ page }) => {
  await open(page, '#/settings')
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await page.reload() // now the worker answers this page's requests
  expect(await page.evaluate(() => !!navigator.serviceWorker.controller)).toBe(true)

  await page.getByRole('link', { name: 'About Sidedoor' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Sidedoor' })).toBeVisible()
  await expect(page.getByRole('navigation')).toHaveCount(0) // not the app
  await expect(page.getByRole('link', { name: 'Send feedback' })).toHaveAttribute('href', /^mailto:/)
  expect(await litCount(page)).toBe(1)
  await expectNoAxe(page, 'about')

  await page.getByRole('link', { name: 'Privacy' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Privacy' })).toBeVisible()
  await expect(page.getByText('Your check-in answers about energy and mood never leave your phone.')).toBeVisible()
  expect(await litCount(page)).toBe(0)
  await expectNoAxe(page, 'privacy')

  await page.getByRole('link', { name: 'Open Sidedoor' }).click()
  await expect(page.getByRole('navigation', { name: 'Screens' })).toBeVisible()
})

test('About follows the theme chosen in the app', async ({ page }) => {
  await page.emulateMedia({ colorScheme: 'light' })
  await open(page, '#/settings')
  await page.getByRole('button', { name: 'Dusk', exact: true }).click()
  await page.getByRole('link', { name: 'About Sidedoor' }).click()
  await expect(page.getByRole('heading', { level: 1, name: 'Sidedoor' })).toBeVisible()
  expect(await page.evaluate(() => document.documentElement.dataset.theme)).toBe('dusk')
})
