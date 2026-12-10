import { expect, test, vi } from 'vitest'
import { pushWorker } from './pushWorker.ts'

const scope = 'https://example.test/app/'

/** Runs the script against a pretend service worker and returns what it did. */
function worker(openAt: string[] = []) {
  const on: Record<string, (event: object) => void> = {}
  const windows = openAt.map(url => {
    const client = { url, focus: vi.fn(async () => client), navigate: vi.fn(async () => client) }
    return client
  })
  const self = {
    addEventListener: (type: string, listener: (event: object) => void) => { on[type] = listener },
    registration: { scope, showNotification: vi.fn(async () => {}) },
    clients: { matchAll: async () => windows, openWindow: vi.fn(async () => {}) },
  }
  new Function('self', pushWorker('Sidedoor', 'Two small things are "ready".'))(self)
  const fire = async (type: string, extra: object = {}) => {
    let work: Promise<unknown> = Promise.resolve()
    on[type]({ ...extra, waitUntil: (p: Promise<unknown>) => { work = p } })
    await work
  }
  return { self, windows, fire }
}

const click = () => ({ notification: { close: vi.fn() } })

test('a push shows the app’s own words, whatever it carried', async () => {
  const { self, fire } = worker()
  await fire('push', { data: { text: () => 'Taxes are due' } })
  expect(self.registration.showNotification).toHaveBeenCalledWith(
    'Sidedoor', { body: 'Two small things are "ready".', icon: 'pwa-192.png', tag: 'nudge' })
})

test('tapping it opens Now', async () => {
  const closed = worker()
  const event = click()
  await closed.fire('notificationclick', event)
  expect(event.notification.close).toHaveBeenCalled()
  expect(closed.self.clients.openWindow).toHaveBeenCalledWith(`${scope}#/now`)

  const open = worker([`${scope}#/list`])
  await open.fire('notificationclick', click())
  expect(open.windows[0].navigate).toHaveBeenCalledWith(`${scope}#/now`)
  expect(open.self.clients.openWindow).not.toHaveBeenCalled()
})

test('tapping it while doing a task stays on the task', async () => {
  const { windows, fire } = worker([`${scope}#/doing`])
  await fire('notificationclick', click())
  expect(windows[0].focus).toHaveBeenCalled()
  expect(windows[0].navigate).not.toHaveBeenCalled()
})
