import { afterEach, beforeEach, expect, test, vi } from 'vitest'
import { db } from './db.ts'
import { getSetting } from './settings.ts'
import { signIn } from './testAccount.ts'

const server = vi.hoisted(() => {
  // The module reads the key as it loads.
  vi.stubEnv('VITE_VAPID_PUBLIC_KEY', `B${'A'.repeat(86)}`)
  return { log: [] as string[], refuse: 0 }
})
vi.mock('./supabase.ts', () => ({
  hasProject: true,
  supabase: async () => ({
    from: () => ({
      upsert: async (row: { endpoint: string }) => {
        server.log.push(`save ${row.endpoint}`)
        return { error: server.refuse-- > 0 ? { code: '42501' } : null }
      },
      delete: () => ({ eq: async (_: string, endpoint: string) => { server.log.push(`delete ${endpoint}`) } }),
    }),
  }),
}))
const { forgetThisDevice, turnOn } = await import('./push.ts')

let subscription: string | null
let made = 0

function browser({ allow = true, online = true } = {}) {
  const wrap = (endpoint: string) => ({
    endpoint,
    toJSON: () => ({ endpoint, keys: { p256dh: 'k', auth: 'a' } }),
    unsubscribe: async () => {
      server.log.push(`unsubscribe ${endpoint}`)
      subscription = null
    },
  })
  const registration = {
    pushManager: {
      getSubscription: async () => (subscription ? wrap(subscription) : null),
      subscribe: async () => wrap(subscription = `https://push.test/${++made}`),
    },
  }
  vi.stubGlobal('navigator', {
    onLine: online,
    serviceWorker: { ready: Promise.resolve(registration), getRegistration: async () => registration },
  })
  vi.stubGlobal('window', { PushManager: {}, Notification: {} })
  vi.stubGlobal('Notification', { permission: 'default', requestPermission: async () => (allow ? 'granted' : 'denied') })
}

beforeEach(async () => {
  server.log = []
  server.refuse = 0
  subscription = null
  made = 0
  vi.spyOn(console, 'warn').mockImplementation(() => {})
  await db.delete()
  await db.open()
  await signIn()
})
afterEach(() => { vi.unstubAllGlobals() })

const queued = async () => (await db.outbox.toArray()).map(e => e.patch)

test('turning it on saves this device, then queues the time as the server writes it', async () => {
  browser()
  expect(await turnOn('07:30:00')).toBe('on')
  expect(server.log).toEqual(['save https://push.test/1'])
  expect(await queued()).toEqual([{ nudge_at: '07:30:00' }])
})

test('an address another account left behind is swapped for a new one', async () => {
  browser()
  server.refuse = 1
  expect(await turnOn('07:30:00')).toBe('on')
  expect(server.log).toEqual(['save https://push.test/1', 'unsubscribe https://push.test/1', 'save https://push.test/2'])
})

test('refused or unsaved, the nudge stays off', async () => {
  browser({ allow: false })
  expect(await turnOn('09:00:00')).toBe('blocked')
  browser()
  server.refuse = 2
  expect(await turnOn('09:00:00')).toBe('failed')
  expect(await queued()).toEqual([])
  expect(await getSetting('nudge_at')).toBeNull()
})

test('forgetting the device stops it first, then tells the server', async () => {
  browser()
  subscription = 'https://push.test/mine'
  await forgetThisDevice()
  expect(server.log).toEqual(['unsubscribe https://push.test/mine', 'delete https://push.test/mine'])
})

test('offline, forgetting still stops pushes arriving here', async () => {
  browser({ online: false })
  subscription = 'https://push.test/mine'
  await forgetThisDevice()
  expect(server.log).toEqual(['unsubscribe https://push.test/mine'])
})
