// A real push handed to the built service worker. The full Chromium is needed: the headless shell
// Playwright uses by default refuses notifications.
import { expect, test } from '@playwright/test'
import { open } from './idb.ts'

test.use({ channel: 'chromium', permissions: ['notifications'] })

test('a push shows the generic line, whatever it carries', async ({ page, context }) => {
  await open(page, '#/now')
  // `ready` resolves while the worker may still be activating, which is too soon for a push.
  await expect.poll(() => page.evaluate(async () => (await navigator.serviceWorker.ready).active?.state)).toBe('activated')
  const devtools = await context.newCDPSession(page)
  const registration = new Promise<string>(found => {
    devtools.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
      if (registrations[0]) found(registrations[0].registrationId)
    })
  })
  await devtools.send('ServiceWorker.enable')
  const to = { origin: new URL(page.url()).origin, registrationId: await registration, data: 'Taxes are due' }
  // Handed over again if a busy machine lost it. The shared tag means repeats can't stack.
  await expect(async () => {
    await devtools.send('ServiceWorker.deliverPushMessage', to)
    const shown = await page.evaluate(async () =>
      (await (await navigator.serviceWorker.ready).getNotifications()).map(n => [n.title, n.body]))
    expect(shown).toEqual([['Sidedoor', 'Two small things are ready when you are.']])
  }).toPass({ timeout: 15_000 })
})
