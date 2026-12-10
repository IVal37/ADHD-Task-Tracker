// A real push handed to the built service worker. The full Chromium is needed: the headless shell
// Playwright uses by default refuses notifications.
import { expect, test } from '@playwright/test'
import { open } from './idb.ts'

test.use({ channel: 'chromium', permissions: ['notifications'] })

test('a push shows the generic line, whatever it carries', async ({ page, context }) => {
  await open(page, '#/now')
  await page.evaluate(() => navigator.serviceWorker.ready)
  const devtools = await context.newCDPSession(page)
  const registration = new Promise<string>(found => {
    devtools.on('ServiceWorker.workerRegistrationUpdated', ({ registrations }) => {
      if (registrations[0]) found(registrations[0].registrationId)
    })
  })
  await devtools.send('ServiceWorker.enable')
  await devtools.send('ServiceWorker.deliverPushMessage', {
    origin: new URL(page.url()).origin, registrationId: await registration, data: 'Taxes are due',
  })
  await expect.poll(() => page.evaluate(async () =>
    (await (await navigator.serviceWorker.ready).getNotifications()).map(n => [n.title, n.body])))
    .toEqual([['Sidedoor', 'Two small things are ready when you are.']])
})
