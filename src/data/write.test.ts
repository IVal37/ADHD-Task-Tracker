import { beforeEach, expect, test } from 'vitest'
import { db } from './db.ts'
import { getSetting, setSetting } from './settings.ts'
import { today } from './today.ts'
import { signIn } from './testAccount.ts'
import { commit } from './write.ts'

beforeEach(async () => {
  await db.delete()
  await db.open()
})

test('signed out, nothing is queued', async () => {
  await setSetting('day_start_hour', 6)
  expect(await getSetting('day_start_hour')).toBe(6)
  expect(await db.outbox.count()).toBe(0)
})

test('signed in, the change and its outbox row are saved together or not at all', async () => {
  await signIn()
  await setSetting('rest_on', '2026-12-07')
  expect(await db.outbox.toArray()).toMatchObject([{ table: 'profile', op: 'update', patch: { rest_on: '2026-12-07' } }])

  await expect(commit([db.settings], async log => {
    await db.settings.put({ key: 'nudge_at', value: '09:00' })
    log({ table: 'profile', row_id: 'me', op: 'update', patch: { nudge_at: '09:00' } })
    throw new Error('stop')
  })).rejects.toThrow('stop')
  expect(await getSetting('nudge_at')).toBeNull()
  expect(await db.outbox.count()).toBe(1)
})

test('today follows the day start hour, 4 am unless changed', async () => {
  const oneAm = new Date(2026, 11, 8, 1, 0) // local time, whatever the machine's zone
  expect(await today(oneAm)).toBe('2026-12-07')
  await setSetting('day_start_hour', 0)
  expect(await today(oneAm)).toBe('2026-12-08')
})

test('after a reload, a signed-in device still queues, before any session is restored', async () => {
  await signIn()
  db.close()
  await db.open()
  await setSetting('rest_on', '2026-12-07')
  expect(await db.outbox.count()).toBe(1)
})
