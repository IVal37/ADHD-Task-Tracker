import { beforeEach, expect, test, vi } from 'vitest'
import { db } from './db.ts'
import { Rejected, type Remote } from './remote.ts'
import { getLocal, setLocal } from './local.ts'
import { getSetting, setSetting } from './settings.ts'
import { saveCheckin } from './checkins.ts'
import { clearDevice, flush, pull } from './sync.ts'
import { addTask, completeTask } from './tasks.ts'
import { signIn } from './testAccount.ts'
import { today } from './today.ts'
import { taskRow } from './types.ts'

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

const stored = { day_start_hour: 4, nudge_at: null, rest_on: null }
const server = (n: number, o: object = {}) => ({
  ...taskRow({ id: `task-${n}`, title: `theirs ${n}` }, now), user_id: 'u',
  updated_at: '2026-12-07T20:00:00.123456+00:00', ...o,
})

/** A server holding these tasks. Records what each pull asked for. */
function holding(tasks: ReturnType<typeof server>[], profile = stored) {
  const asked: (string | null)[] = []
  const remote: Remote = {
    ...recorder().remote,
    rows: async (table, since) => (table === 'tasks' ? (asked.push(since), tasks) : []),
    profile: async () => profile,
  }
  return { remote, asked }
}

test('rows arrive as the app writes them, and nothing is queued back', async () => {
  const { remote } = holding([server(1, { done_at: '2026-12-07T09:00:00+00:00', status: 'done' })])
  await pull(remote, now)
  const row = (await db.tasks.get('task-1'))!
  expect(row).toMatchObject({ updated_at: '2026-12-07T20:00:00.123Z', done_at: '2026-12-07T09:00:00.000Z' })
  expect(row).not.toHaveProperty('user_id')
  expect(await db.outbox.count()).toBe(0)
})

test('the next pull asks from the newest row, less two minutes', async () => {
  const { remote, asked } = holding([server(1)])
  await pull(remote, now)
  await pull(remote, now)
  expect(asked).toEqual([null, '2026-12-07T19:58:00.123Z'])
})

test('a change still waiting to be sent is not overwritten, and is asked for again', async () => {
  const id = await add('mine')
  await pull(holding([server(1, { id, title: 'theirs' })]).remote, now)
  expect((await db.tasks.get(id))!.title).toBe('mine')
  expect(await getLocal('pull_cursor')).toBeNull()
})

test('after 30 days away, the server copy replaces this one, apart from unsent changes', async () => {
  await db.tasks.add(taskRow({ id: 'gone', title: 'removed on the server' }, now))
  const unsent = await add('not sent yet')
  await setLocal('pull_cursor', '2026-11-01T00:00:00.000Z')
  await setLocal('pulled_at', '2026-11-01T00:00:00.000Z')
  const { remote, asked } = holding([server(1)])
  await pull(remote, now)
  expect(asked).toEqual([null])
  expect((await db.tasks.toArray()).map(t => t.id).sort()).toEqual(['task-1', unsent].sort())
})

test('a first pull never removes what is already here', async () => {
  await db.tasks.add(taskRow({ id: 'local', title: 'here' }, now))
  await pull(holding([]).remote, now)
  expect(await db.tasks.count()).toBe(1)
})

test('a pulled day start never turns today back into yesterday', async () => {
  const fiveAm = new Date(2026, 11, 8, 5, 0) // local time, whatever the machine's zone
  await pull(holding([], { ...stored, day_start_hour: 6 }).remote, fiveAm)
  expect(await getSetting('day_start_hour')).toBe(6)
  expect(await today(fiveAm)).toBe('2026-12-08')
  expect(await db.outbox.count()).toBe(0)
})

test('signing out clears the account from the device and keeps what is about the device', async () => {
  await add('private')
  await add('take meds every day')
  await saveCheckin({ energy: 1, mood: 'low', minutes: 5 }, '2026-12-07')
  await setSetting('rest_on', '2026-12-07')
  await setLocal('folded', ['weekly'])
  await setLocal('speech_failed', true)
  await setLocal('doing', { task_id: 'x', started_at: now.toISOString(), minutes: 5 })

  await clearDevice(now)
  for (const table of [db.tasks, db.repeats, db.checkins, db.outbox]) expect(await table.count()).toBe(0)
  expect(await getLocal('account')).toBeNull()
  expect(await getLocal('doing')).toBeNull()
  expect(await getSetting('rest_on')).toBeNull()
  expect(await getLocal('folded')).toEqual(['weekly'])
  expect(await getLocal('speech_failed')).toBe(true)
  expect(await getLocal('first_run')).toBe('done')
})

test('signing out never turns today back into yesterday', async () => {
  const twoAm = new Date(2026, 11, 8, 2, 0)
  await setSetting('day_start_hour', 0)
  expect(await today(twoAm)).toBe('2026-12-08')
  await clearDevice(twoAm)
  expect(await getSetting('day_start_hour')).toBe(4)
  expect(await today(twoAm)).toBe('2026-12-08')
})
