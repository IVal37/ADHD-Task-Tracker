// Phase 4's "only one element uses --lit in every state". Each state is checked in Day, Dusk and
// lower contrast, with the sizes from SPEC 5. Set SCREENSHOT_DIR to also save phone screenshots.
import { expect, test, type Page } from '@playwright/test'
import { button, captureField, door, finishLit, la, openNow, startLit } from './helpers.ts'
import { task } from './idb.ts'
import { litCount } from './lit.ts'

test.use({ timezoneId: 'America/Los_Angeles' })

const list = [
  task(1, { title: 'Refill meds', important: true, effort: 1, minutes: 5 }),
  task(2, { title: 'Email landlord', important: true, minutes: 5 }),
  task(3, { title: 'Taxes', important: true, due_on: '2026-12-09' }),
  task(4, { title: 'Dishes' }),
  task(5, { title: 'Pay rent', due_on: '2026-12-08', effort: 3, minutes: 60 }),
  task(6, { title: 'Find the warranty for the dishwasher and send it to the building manager' }),
]

async function state(page: Page, name: string, lit: 0 | 1) {
  for (const scheme of ['light', 'dark'] as const) {
    await page.emulateMedia({ colorScheme: scheme })
    for (const contrast of ['', 'lower']) {
      await page.evaluate(c => { document.documentElement.dataset.contrast = c }, contrast)
      expect(await litCount(page), `${name}, ${scheme} ${contrast}`).toBe(lit)
    }
    await page.evaluate(() => { delete document.documentElement.dataset.contrast })
    const dir = process.env.SCREENSHOT_DIR
    if (dir && test.info().project.name === 'phone') {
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
