import { beforeEach, expect, test, vi } from 'vitest'
import { db } from './db.ts'
import { Rejected, type Remote } from './remote.ts'
import { setSetting } from './settings.ts'
import { flush } from './sync.ts'
import { addTask, completeTask } from './tasks.ts'
import { signIn } from './testAccount.ts'

const now = new Date('2026-12-07T20:00:00Z')
const add = async (title: string) => (await addTask(title, '2026-12-07', now))!.taskId!

/** Records what it is sent. `fail` decides what each request throws. */
function recorder(fail: (call: string) => Error | undefined = () => undefined) {
  const calls: string[] = []
  const record = async (call: string) => {
    const error = fail(call)
    if (error) throw error
    calls.push(call)
  }
  const titles = (rows: object[]) => (rows as { title: string }[]).map(r => r.title).join()
  const remote: Remote = {
    insert: (table, rows) => record(`insert ${table} ${titles(rows)}`),
    update: (table, _id, patch, ifOpen) => record(`update ${table} ${Object.keys(patch).sort().join()}${ifOpen ? ' ifOpen' : ''}`),
    updateProfile: patch => record(`profile ${Object.keys(patch).join()}`),
    rows: async () => [],
    profile: async () => ({ day_start_hour: 4, nudge_at: null, rest_on: null }),
  }
  return { remote, calls }
}

beforeEach(async () => {
  await db.delete()
  await db.open()
  await signIn()
})

test('sends changes in order, with a run of inserts as one request', async () => {
  const id = await add('a')
  await add('b')
  await completeTask(id, now)
  await setSetting('rest_on', '2026-12-07')

  const { remote, calls } = recorder()
  await flush(remote)
  expect(calls).toEqual(['insert tasks a,b', 'update tasks done_at,status,updated_at', 'profile rest_on'])
  expect(await db.outbox.count()).toBe(0)
})

test('a failed request keeps it and everything after it for later', async () => {
  const id = await add('a')
  await completeTask(id, now)
  const offline = recorder(call => (call.startsWith('update') ? new Error('offline') : undefined))
  await expect(flush(offline.remote)).rejects.toThrow('offline')
  expect(await db.outbox.count()).toBe(1)

  const { remote, calls } = recorder()
  await flush(remote)
  expect(calls).toEqual(['update tasks done_at,status,updated_at'])
})

test('a change the server will never take is dropped alone, without logging its words', async () => {
  const warn = vi.spyOn(console, 'warn').mockImplementation(() => {})
  for (const title of ['good one', 'private words', 'good two']) await add(title)

  const { remote, calls } = recorder(call => (call.includes('private') ? new Rejected('23514') : undefined))
  await flush(remote)
  expect(calls).toEqual(['insert tasks good one', 'insert tasks good two'])
  expect(await db.outbox.count()).toBe(0)
  expect(warn.mock.calls.flat().join()).toBe('sync dropped one tasks insert: 23514')
  warn.mockRestore()
})
