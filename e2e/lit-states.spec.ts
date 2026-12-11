// Phase 4's "only one element uses --lit in every state". Each state is checked in Day, Dusk and
// lower contrast, with the sizes from SPEC 5. Set SCREENSHOT_DIR to also save phone screenshots.
import { expect, test, type Page } from '@playwright/test'
import { button, captureField, door, finishLit, la, openNow, startLit } from './helpers.ts'
import { open, repeat, seed, task } from './idb.ts'
import { expectNoAxe } from './axe.ts'
import { litCount } from './lit.ts'
import { fakeSupabase, signIn } from './supabase.ts'

test.use({ timezoneId: 'America/Los_Angeles' })
// Each state is scanned by axe in four palettes, which takes a while.
test.slow()

const list = [
  task(1, { title: 'Refill meds', important: true, effort: 1, minutes: 5 }),
  task(2, { title: 'Email landlord', important: true, minutes: 5 }),
  task(3, { title: 'Taxes', important: true, due_on: '2026-12-09' }),
  task(4, { title: 'Dishes' }),
  task(5, { title: 'Pay rent', due_on: '2026-12-08', effort: 3, minutes: 60 }),
  task(6, { title: 'Find the warranty for the dishwasher and send it to the building manager' }),
]

// The system's scheme, and a theme chosen in Settings that may go against it.
const looks = [
  { scheme: 'light', theme: '' }, { scheme: 'dark', theme: '' },
  { scheme: 'dark', theme: 'day' }, { scheme: 'light', theme: 'dusk' },
] as const

const setLook = (page: Page, theme: string, contrast: string) => page.evaluate(([t, c]) => {
  const root = document.documentElement
  if (t) root.dataset.theme = t
  else delete root.dataset.theme
  if (c) root.dataset.contrast = c
  else delete root.dataset.contrast
}, [theme, contrast])

async function state(page: Page, name: string, lit: 0 | 1) {
  await expectNoAxe(page, name)
  for (const { scheme, theme } of looks) {
    await page.emulateMedia({ colorScheme: scheme })
    for (const contrast of ['', 'lower']) {
      await setLook(page, theme, contrast)
      const look = `${name}, ${scheme} ${theme} ${contrast}`
      expect(await litCount(page), look).toBe(lit)
      // A chosen theme has the same colours as the system's, so each palette is checked once.
      if (!theme && (contrast || scheme === 'dark')) await expectNoAxe(page, look, 'color-contrast')
    }
    await setLook(page, '', '')
    const dir = process.env.SCREENSHOT_DIR
    if (dir && !theme && test.info().project.name === 'phone') {
      await page.screenshot({ path: `${dir}/${name}-${scheme === 'light' ? 'day' : 'dusk'}.png` })
    }
  }
  const problems = await page.evaluate(() => ({
    smallText: [...document.querySelectorAll('body *')]
      .filter(el => [...el.childNodes].some(n => n.nodeType === Node.TEXT_NODE && n.textContent?.trim()))
      .filter(el => parseFloat(getComputedStyle(el).fontSize) < 16).map(el => el.textContent),
    shortTargets: [...document.querySelectorAll('button, a, input:not([type="checkbox"]), label.starter')]
      .filter(el => el.checkVisibility() && el.getBoundingClientRect().height > 1 && el.getBoundingClientRect().height < 48)
      .map(el => el.outerHTML.slice(0, 80)),
    scrollsSideways: document.documentElement.scrollWidth > document.documentElement.clientWidth,
  }))
  expect(problems, name).toEqual({ smallText: [], shortTargets: [], scrollsSideways: false })
}

test('the check-in, the picks and Doing', async ({ page }) => {
  await openNow(page, list)
  await expect(button(page, 'Flat')).toBeVisible()
  await state(page, 'checkin-energy', 1)
  await button(page, 'OK').click()
  await state(page, 'checkin-head', 1)
  await button(page, 'Fine').click()
  await state(page, 'checkin-time', 1)
  await button(page, '20 minutes').click()
  await expect(startLit(page)).toBeVisible()
  await state(page, 'picks', 1)
  await captureField(page).fill('Book the dentist')
  await state(page, 'picks-typing', 1)
  await captureField(page).fill('')
  await startLit(page).click()
  await expect(button(page, 'Done')).toBeVisible()
  await page.clock.runFor('03:00')
  await state(page, 'doing', 1)
  await button(page, 'Add a thought').click()
  await state(page, 'doing-adding', 1)
  await captureField(page).fill('buy stamps')
  await state(page, 'doing-typing', 1)
  await captureField(page).fill('')
  await button(page, 'Stop here').click()
  await expect(page.getByText('Started. That counts.')).toBeVisible()
  await state(page, 'stopped', 1)
})

test('avoid mode, then everything passed', async ({ page }) => {
  await openNow(page, list)
  await button(page, 'Just pick something').click()
  await button(page, 'Avoiding something?').click()
  await state(page, 'avoid-picker', 1)
  await button(page, 'Taxes').click()
  await expect(page.getByText('Leaving alone: Taxes')).toBeVisible()
  await state(page, 'avoid-line', 1)
  await finishLit(page)
  await finishLit(page)
  await expect(page.getByRole('form')).toBeVisible()
  await state(page, 'avoid-offer', 1)
  await page.getByRole('form').getByRole('button', { name: 'Not today' }).click()
  await expect(page.getByText('Not today: Taxes')).toBeVisible()
  await state(page, 'avoid-put-off', 1)
  while (await button(page, 'Something else').count()) {
    const before = await door(page).innerText()
    await button(page, 'Something else').click()
    await expect(door(page)).not.toHaveText(before, { useInnerText: true })
  }
  await state(page, 'everything', 1)
})

test('a short start and the rest day', async ({ page }) => {
  await openNow(page, [
    task(1, { title: 'Pay rent', due_on: '2026-12-08', effort: 3, minutes: 60 }),
    task(2, { title: 'Call the bank', due_on: '2026-12-08', minutes: 60 }),
  ])
  await button(page, 'Just pick something').click()
  await expect(startLit(page)).toBeVisible()
  await expect(door(page)).toContainText('Just 5 minutes of it')
  await state(page, 'short-start', 1)
  await button(page, 'Rest today').click()
  await expect(page.getByText('Resting today.')).toBeVisible()
  await state(page, 'rest-due', 1)
})

test('nothing to do next means nothing lit', async ({ page }) => {
  await openNow(page, [])
  await expect(page.getByText('Nothing here yet.')).toBeVisible()
  await state(page, 'empty', 0)
  await captureField(page).fill('something')
  await state(page, 'empty-typing', 1)
})

test('all put off', async ({ page }) => {
  await openNow(page, [task(1, { hidden_until: '2026-12-09' })])
  await expect(page.getByText("That's everything for today.")).toBeVisible()
  await state(page, 'all-put-off', 0)
})

test('a rest day with nothing due', async ({ page }) => {
  await openNow(page, [task(1, { title: 'Return shoes' })])
  await button(page, 'Just pick something').click()
  await button(page, 'Rest today').click()
  await expect(page.getByText('Resting today.')).toBeVisible()
  await state(page, 'rest-nothing', 0)
})

test('first run', async ({ page }) => {
  await page.clock.install({ time: la('2026-12-08T09:00') })
  await page.goto('#/now')
  await expect(button(page, 'Skip')).toBeVisible()
  await state(page, 'first-thought', 0)
  await captureField(page).fill('return shoes')
  await state(page, 'first-thought-typing', 1)
  await captureField(page).press('Enter')
  await expect(page.getByRole('checkbox', { name: 'Dishes' })).toBeVisible()
  await state(page, 'first-repeats', 0)
  await page.getByRole('checkbox', { name: 'Dishes' }).check()
  await state(page, 'first-repeats-ticked', 1)
})

test.describe('first run on an iPhone', () => {
  test.use({ userAgent: 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_7 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/26.0 Mobile/15E148 Safari/604.1' })

  test('the install step', async ({ page }) => {
    await page.goto('#/now')
    await expect(button(page, 'Continue in browser')).toBeVisible()
    await state(page, 'first-install', 0)
  })
})

test.describe('List, Repeats and Settings: nothing lit at rest', () => {
  test.use({ serviceWorkers: 'block' })
  const rules = [
    repeat(1, { title: 'Take meds', starts_on: '2026-12-01' }),
    repeat(2, { title: 'Trash', freq: 'weekly', weekdays: [4], starts_on: '2026-12-03' }),
  ]

  test('List', async ({ page }) => {
    await page.clock.install({ time: la('2026-12-08T09:00') })
    await seed(page, '#/list', { tasks: list, repeats: rules })
    await expect(page.getByRole('checkbox', { name: 'Refill meds' })).toBeVisible()
    await state(page, 'list', 0)
    await page.getByRole('button', { name: 'Email landlord', exact: true }).click()
    await expect(page.getByRole('textbox', { name: 'First step' })).toBeVisible()
    await state(page, 'list-open', 0)
    await page.getByRole('button', { name: 'Take meds', exact: true }).click()
    await state(page, 'list-open-copy', 0)
    await page.getByRole('checkbox', { name: 'Dishes' }).check()
    await expect(button(page, 'Undo')).toBeVisible()
    await state(page, 'list-undo', 0)
    await page.clock.runFor(4500)
    await page.getByRole('button', { name: 'Done today: 1' }).click()
    await state(page, 'list-done-today', 0)
    await captureField(page).fill('something')
    await state(page, 'list-typing', 1)
  })

  test('Repeats', async ({ page }) => {
    await page.clock.install({ time: la('2026-12-08T09:00') })
    await seed(page, '#/repeats', { repeats: rules })
    await expect(page.getByRole('button', { name: /Trash/ })).toBeVisible()
    await state(page, 'repeats', 0)
    await page.getByRole('button', { name: /Trash/ }).click()
    await expect(page.getByRole('textbox', { name: 'Name' })).toBeVisible()
    await state(page, 'repeats-open', 0)
  })

  test('Repeats, empty', async ({ page }) => {
    await open(page, '#/repeats')
    await expect(page.getByText('Nothing repeats yet.')).toBeVisible()
    await state(page, 'repeats-empty', 0)
  })

  test('Settings, signed out and in', async ({ page }) => {
    await fakeSupabase(page)
    await open(page, '#/settings')
    await state(page, 'settings', 0)
    await signIn(page)
    await state(page, 'settings-signed-in', 0)
    await button(page, 'Delete account').click()
    await expect(page.getByRole('dialog')).toBeVisible()
    await state(page, 'settings-delete', 0)
  })

  test('first run, signing in', async ({ page }) => {
    await fakeSupabase(page)
    await page.goto('#/now')
    await button(page, 'Sign in').click()
    await state(page, 'first-sign-in', 0)
  })
})
