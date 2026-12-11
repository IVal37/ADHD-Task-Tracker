import { beforeEach, expect, test, vi } from 'vitest'
import { EVENTS } from '../../supabase/functions/count/handler.ts'
import { saveCheckin } from './checkins.ts'
import { addCount, COUNT_EVENTS, flushCounts, setCountsOff } from './counts.ts'
import { db } from './db.ts'
import { getLocal, setLocal } from './local.ts'
import { clearDevice } from './sync.ts'
import { addTask, completeTask } from './tasks.ts'

// This build has a project, as the deployed app does. The test build has none.
vi.mock('./supabase.ts', async original => ({
  ...await original<typeof import('./supabase.ts')>(),
  hasProject: true,
  project: { url: 'https://p.test', key: 'sb_publishable_x' },
}))

const day = '2026-12-10'
const queue = () => getLocal('count_queue')

/** Answers each request with `status`, and keeps what was sent. */
function server(status = 204) {
  const sent: { url: string; init: RequestInit; body: { install_id: string; counts: object[] } }[] = []
  const send = vi.fn(async (url: string | URL | Request, init?: RequestInit) => {
    sent.push({ url: String(url), init: init!, body: JSON.parse(String(init!.body)) })
    return new Response(null, { status })
  }) as unknown as typeof fetch
  return { send, sent }
}

beforeEach(async () => {
  await db.delete()
  await db.open()
})

test('the six events are the six the server takes', () => {
  expect([...COUNT_EVENTS]).toEqual([...EVENTS])
})

test('the same day and event add up, and old days are dropped', async () => {
  await addCount('opened', day)
  await addCount('opened', day)
  await addCount('done', day)
  await setLocal('count_queue', { ...await queue(), '2026-11-01|opened': 4 })
  await addCount('added', day)
  expect(await queue()).toEqual({ [`${day}|opened`]: 2, [`${day}|done`]: 1, [`${day}|added`]: 1 })
})

test('saving, checking in and finishing count, without anything about the task or the answers', async () => {
  await addTask('email landlord', day)
  await saveCheckin({ energy: 1, mood: 'low', minutes: 5 }, day)
  const id = (await db.tasks.toArray())[0]!.id
  await completeTask(id)
  await vi.waitFor(async () => expect(Object.values(await queue()).reduce((a, b) => a + b, 0)).toBe(3))
  expect(Object.keys(await queue()).map(k => k.split('|')[1]).sort()).toEqual(['added', 'checked_in', 'done'])
  expect(JSON.stringify(await db.settings.toArray())).not.toMatch(/landlord|low|energy|mood/)
})

test('a flush sends totals with only the public key, then takes them off the queue', async () => {
  await addCount('opened', day)
  await addCount('opened', day)
  const { send, sent } = server()
  await flushCounts(send)
  expect(sent).toHaveLength(1)
  expect(sent[0]!.url).toBe('https://p.test/functions/v1/count')
  expect(sent[0]!.init.headers).toEqual({ 'content-type': 'application/json', apikey: 'sb_publishable_x' })
  expect(sent[0]!.init.credentials).toBe('omit')
  expect(sent[0]!.body).toEqual({ install_id: await getLocal('install_id'), counts: [{ day, event: 'opened', n: 2 }] })
  expect(await queue()).toEqual({})
})

test('counts made while sending stay for next time', async () => {
  await addCount('opened', day)
  const send = (async () => {
    await addCount('opened', day)
    return new Response(null, { status: 204 })
  }) as unknown as typeof fetch
  await flushCounts(send)
  expect(await queue()).toEqual({ [`${day}|opened`]: 1 })
})

test('a server that can\'t take them now keeps them; one that never will drops them', async () => {
  await addCount('opened', day)
  await flushCounts(server(503).send)
  expect(await queue()).toEqual({ [`${day}|opened`]: 1 })
  await flushCounts(server(400).send)
  expect(await queue()).toEqual({})
})

test('the install id is the same each time, has nothing of the account, and stays after sign-out', async () => {
  await setLocal('account', { user_id: 'user-a', email: 'a@example.test' })
  await addCount('opened', day)
  const { send, sent } = server()
  await flushCounts(send)
  const id = await getLocal('install_id')
  await clearDevice()
  await addCount('opened', day)
  await flushCounts(send)
  expect(sent.map(s => s.body.install_id)).toEqual([id, id])
  expect(JSON.stringify(sent)).not.toMatch(/user-a|example\.test|authorization/i)
})

test('off counts nothing, drops what was waiting, and sends nothing', async () => {
  await addCount('opened', day)
  await setCountsOff(true)
  expect(await queue()).toEqual({})
  await addCount('done', day)
  const { send, sent } = server()
  await flushCounts(send)
  expect(await queue()).toEqual({})
  expect(sent).toEqual([])
})
