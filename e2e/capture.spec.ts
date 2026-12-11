import { expect, test, type Page } from '@playwright/test'
import { idb, open } from './idb.ts'
import { litCount } from './lit.ts'

test.use({ timezoneId: 'America/Los_Angeles' })

const field = (page: Page) => page.getByRole('textbox', { name: "What's on your mind?" })
const add = (page: Page) => page.getByRole('button', { name: 'Add', exact: true })
const howOften = (page: Page) => page.getByRole('group', { name: 'How often' })
const band = (page: Page, name: string) => page.locator('section.band').filter({ has: page.getByRole('heading', { name }) })

async function save(page: Page, text: string) {
  await field(page).fill(text)
  await add(page).click()
  await expect(howOften(page)).toBeVisible()
}

test.beforeEach(async ({ page }) => {
  await page.clock.install({ time: new Date('2026-12-07T09:00:00-08:00') })
  await open(page, '#/now')
})

test('from a cold open, type and Add saves a task', async ({ page }) => {
  await page.goto('#/now')
  await field(page).fill('return shoes') // action 1
  await add(page).click()                // action 2
  await expect(field(page)).toHaveValue('')
  await expect(field(page)).toBeFocused()
  await expect(howOften(page).getByRole('button', { name: 'One time' })).toHaveAttribute('aria-pressed', 'true')
  await expect(page.getByText('Saved. return shoes')).toBeAttached()
  await page.getByRole('link', { name: 'List' }).click()
  await expect(band(page, 'One time').getByRole('checkbox', { name: 'return shoes' })).toBeVisible()
})

test('Enter saves, and blank text saves nothing', async ({ page }) => {
  await page.goto('#/list')
  await field(page).fill('   ')
  await expect(add(page)).toHaveCount(0)
  await field(page).press('Enter')
  await field(page).fill('call mom tomorrow')
  await field(page).press('Enter')
  await expect(band(page, 'One time').getByRole('checkbox', { name: 'call mom' })).toBeVisible()
  await expect(band(page, 'One time')).toContainText('tomorrow')
  expect(await idb(page, 'tasks')).toHaveLength(1)
})

test('the choices leave after 8 seconds, but stay while the keyboard is on them', async ({ page }) => {
  await page.goto('#/list')
  await save(page, 'one')
  await page.clock.runFor(8500)
  await expect(howOften(page)).toHaveCount(0)

  await save(page, 'two')
  await field(page).press('Shift+Tab')
  await expect(howOften(page).getByRole('button', { name: 'Monthly' })).toBeFocused()
  await page.clock.runFor(20_000)
  await expect(howOften(page)).toBeVisible()
  await field(page).focus()
  await page.clock.runFor(8500)
  await expect(howOften(page)).toHaveCount(0)
})

test('one tap makes it a repeat, and one tap takes it back', async ({ page }) => {
  await page.goto('#/list')
  await save(page, 'stretch')
  await howOften(page).getByRole('button', { name: 'Daily' }).click()
  await expect(band(page, 'Daily').getByRole('checkbox', { name: 'stretch' })).toBeVisible()
  await expect(band(page, 'One time').getByRole('checkbox')).toHaveCount(0)
  await expect(field(page)).toBeFocused()

  await howOften(page).getByRole('button', { name: 'One time' }).click()
  await expect(band(page, 'One time').getByRole('checkbox', { name: 'stretch' })).toBeVisible()
  await expect(band(page, 'Daily').getByRole('checkbox')).toHaveCount(0)
})

test('a rule the choices do not cover is shown in words', async ({ page }) => {
  await page.goto('#/list')
  await save(page, 'water plants every 3 days')
  await expect(page.getByText('Every 3 days')).toBeVisible()
  await expect(howOften(page).locator('[aria-pressed="true"]')).toHaveCount(0)
})

test('Add is the one lit thing, only while there is text', async ({ page }) => {
  for (const hash of ['#/now', '#/list', '#/repeats']) {
    await page.goto(hash)
    expect(await litCount(page), `${hash} at rest`).toBe(0)
    await field(page).fill('something')
    expect(await litCount(page), `${hash} typing`).toBe(1)
    await field(page).fill('')
  }
})

test('capture works in airplane mode, and the task is still there after reopening', async ({ page, context }) => {
  await page.goto('#/list')
  await page.evaluate(async () => { await navigator.serviceWorker.ready })
  await context.setOffline(true)
  await page.reload()
  await save(page, 'offline thought')
  await page.reload()
  await expect(page.getByRole('checkbox', { name: 'offline thought' })).toBeVisible()
  await context.setOffline(false)
})

test('?add= fills the field without saving, and leaves the URL', async ({ page }) => {
  await page.goto('?add=buy%20milk')
  await expect(field(page)).toHaveValue('buy milk')
  await expect(page).toHaveURL(/ADHD-Task-Tracker\/#\/now$/)
  expect(await idb(page, 'tasks')).toHaveLength(0)
})

test('the manifest offers sharing and a shortcut', async ({ page, request }) => {
  await page.goto('#/now')
  const href = await page.locator('link[rel="manifest"]').getAttribute('href')
  const manifest = await (await request.get(new URL(href!, page.url()).href)).json()
  expect(manifest.share_target).toMatchObject({ method: 'GET', params: { text: 'text' } })
  expect(manifest.shortcuts).toMatchObject([{ name: 'Add a thought', url: './?add=' }])
})

type Mode = 'words' | 'silent' | 'no-speech' | 'started'

async function fakeSpeech(page: Page, mode: Mode) {
  await page.context().grantPermissions(['microphone'])
  await page.addInitScript(mode => {
    const w = window as unknown as Record<string, unknown>
    class Fake {
      onstart?: () => void
      onresult?: (e: unknown) => void
      onerror?: (e: unknown) => void
      onend?: () => void
      start() {
        w.speechStarts = Number(w.speechStarts ?? 0) + 1
        if (mode === 'silent') return
        queueMicrotask(() => {
          this.onstart?.()
          if (mode === 'started') return // listening, and still waiting for words
          if (mode === 'words') this.onresult?.({ results: [[{ transcript: 'call mom' }]] })
          else this.onerror?.({ error: 'no-speech' })
          this.onend?.()
        })
      }
      stop() {}
      abort() {}
    }
    w.SpeechRecognition = Fake
    w.webkitSpeechRecognition = Fake
  }, mode)
  await page.reload() // the fake is in place from the next load
}

const mic = (page: Page) => page.getByRole('button', { name: 'Speak a task' })
const dictation = (page: Page) => page.getByText('To speak, use the dictation key on your keyboard.')
const starts = (page: Page) => page.evaluate(() => (window as unknown as { speechStarts?: number }).speechStarts ?? 0)

test('spoken words go into the field and wait for Add', async ({ page }) => {
  await fakeSpeech(page, 'words')
  await page.goto('#/list')
  await mic(page).click()
  await expect(field(page)).toHaveValue('call mom')
  await expect(add(page)).toBeVisible()
  expect(await idb(page, 'tasks')).toHaveLength(0)
})

test('it says it is listening once the browser has started', async ({ page }) => {
  await fakeSpeech(page, 'started')
  await page.goto('#/list')
  await mic(page).click()
  await expect(page.getByText('Listening. Tap the mic to stop.')).toBeVisible()
})

test('hearing nothing says so', async ({ page }) => {
  await fakeSpeech(page, 'no-speech')
  await page.goto('#/list')
  await mic(page).click()
  await expect(page.getByText("Didn't catch that. Try again or type it.")).toBeVisible()
})

test('speech that never starts is remembered on this device', async ({ page }) => {
  await fakeSpeech(page, 'silent')
  await page.goto('#/list')
  await mic(page).click()
  // Waiting for a start event that never comes: the mic can be stopped, but nothing says it is listening.
  await expect(page.getByRole('button', { name: 'Stop listening' })).toBeVisible()
  await expect(page.getByText('Listening. Tap the mic to stop.')).toHaveCount(0)
  await page.clock.runFor(2500)
  await expect(dictation(page)).toBeVisible()
  await page.reload()
  await mic(page).click()
  await expect(dictation(page)).toBeVisible()
  expect(await starts(page)).toBe(0)
})

test('offline, the mic points to keyboard dictation without trying', async ({ page, context }) => {
  await fakeSpeech(page, 'words')
  await page.goto('#/list')
  await context.setOffline(true)
  await mic(page).click()
  await expect(dictation(page)).toBeVisible()
  expect(await starts(page)).toBe(0)
  await context.setOffline(false)
})
