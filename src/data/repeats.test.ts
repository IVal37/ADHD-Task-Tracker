import { beforeEach, expect, test } from 'vitest'
import { addDays } from '../lib/repeats.ts'
import { latestCopy, type Before, type Schedule } from '../lib/schedule.ts'
import { db } from './db.ts'
import { refreshRepeats } from './refresh.ts'
import { deleteRepeat, pauseRepeat, renameRepeat, restoreRepeat, resumeRepeat, setSchedule } from './repeats.ts'
import { createRepeat, completeTask, openTasks } from './tasks.ts'
import { signIn } from './testAccount.ts'

const today = '2026-12-07' // a Monday
const now = new Date('2026-12-07T20:00:00Z')
const daily: Schedule = { freq: 'daily', weekdays: [], month_day: null, interval_days: null }
const weekly: Schedule = { ...daily, freq: 'weekly', weekdays: [1] }

const make = (s: Schedule = weekly) => createRepeat({ ...s, title: 'trash', starts_on: today }, today, now)
const rule = async (id: string) => (await db.repeats.get(id))!
const copies = () => db.tasks.orderBy('id').toArray()
const snapshot = async (id: string): Promise<Before> =>
  ({ rule: await rule(id), copy: latestCopy(await db.tasks.toArray(), id) })
const queued = async () => (await db.outbox.toArray()).map(({ table, op, patch, if_open }) => ({ table, op, patch, if_open }))

beforeEach(async () => {
  await db.delete()
  await db.open()
})

test('pausing lapses the open copy, and only if it is still open on the server', async () => {
  const id = await make()
  await signIn()
  await pauseRepeat(id, today, now)
  expect(await openTasks()).toEqual([])
  expect(await queued()).toMatchObject([
    { table: 'repeats', patch: { paused: true } },
    { table: 'tasks', patch: { status: 'lapsed' }, if_open: true },
  ])
})

test('resuming in the same period brings the same copy back', async () => {
  const id = await make()
  const [first] = await openTasks()
  await pauseRepeat(id, today, now)
  await resumeRepeat(id, addDays(today, 3), now)
  expect(await openTasks()).toMatchObject([{ id: first.id }])
  expect(await copies()).toHaveLength(1)
})

test('resuming in a later period makes a new copy and leaves the old one lapsed', async () => {
  const id = await make()
  await pauseRepeat(id, today, now)
  await resumeRepeat(id, addDays(today, 8), now)
  expect(await openTasks()).toMatchObject([{ period_start: '2026-12-14' }])
  expect((await copies()).map(t => t.status).sort()).toEqual(['lapsed', 'open'])
})

test('resuming never reopens a finished copy', async () => {
  const id = await make()
  await completeTask((await openTasks())[0].id, now)
  await pauseRepeat(id, today, now)
  await resumeRepeat(id, today, now)
  expect(await openTasks()).toEqual([])
  expect(await copies()).toMatchObject([{ status: 'done' }])
})

test('a schedule change writes the new start and the shorter copy, and queues only those', async () => {
  const id = await make()
  const before = await snapshot(id)
  await signIn()
  await setSchedule(daily, before, today, now)
  expect(await rule(id)).toMatchObject({ freq: 'daily', starts_on: '2026-12-08' })
  expect(await openTasks()).toMatchObject([{ expires_on: today }])
  const [ruleChange, copyChange] = await queued()
  expect(Object.keys(ruleChange.patch).sort()).toEqual(['freq', 'starts_on', 'updated_at', 'weekdays'])
  expect(Object.keys(copyChange.patch).sort()).toEqual(['expires_on', 'updated_at'])
})

test('changing back restores the rule and its copy exactly', async () => {
  const id = await make()
  const before = await snapshot(id)
  await setSchedule(daily, before, today, now)
  await setSchedule(weekly, before, today, now)
  expect(await rule(id)).toMatchObject({ freq: 'weekly', weekdays: [1], starts_on: today })
  expect(await openTasks()).toMatchObject([{ expires_on: '2026-12-13' }])
  expect(await copies()).toHaveLength(1)
})

test('two quick changes both count, because each starts from the rule as stored', async () => {
  const id = await make(daily)
  const before = await snapshot(id)
  // As two taps on the day buttons: each turns one day off what the rule has.
  const without = (day: number) => (r: Schedule): Schedule =>
    ({ ...daily, weekdays: (r.weekdays.length ? r.weekdays : [0, 1, 2, 3, 4, 5, 6]).filter(d => d !== day) })
  await Promise.all([setSchedule(without(6), before, today, now), setSchedule(without(0), before, today, now)])
  expect(await rule(id)).toMatchObject({ freq: 'daily', weekdays: [1, 2, 3, 4, 5] })
})

test('a copy made after the row opened is still the one a change works from', async () => {
  const every3: Schedule = { ...daily, freq: 'interval', interval_days: 3 }
  const id = await make(every3)
  expect(await openTasks()).toMatchObject([{ period_start: today }])
  // The row opened in the moment before today's copy was made.
  const used = await setSchedule({ ...every3, interval_days: 5 }, { rule: await rule(id), copy: null }, today, now)
  expect(await rule(id)).toMatchObject({ interval_days: 5, starts_on: '2026-12-12' })
  expect(used.copy).toMatchObject({ period_start: today, expires_on: '2026-12-09' })
  // The next change starts from the same snapshot, so going back puts the copy back too.
  await setSchedule(every3, used, today, now)
  expect(await openTasks()).toMatchObject([{ period_start: today, expires_on: '2026-12-09' }])
})

test('a change that turns out to change nothing writes nothing', async () => {
  const id = await make()
  await signIn()
  await setSchedule(() => null, await snapshot(id), today, now)
  expect(await queued()).toEqual([])
})

test('after a change there is never more than one open copy', async () => {
  const id = await make()
  await setSchedule({ ...daily, freq: 'interval', interval_days: 3 }, await snapshot(id), today, now)
  for (let i = 0, day = today; i < 40; i++, day = addDays(day, 1)) {
    await refreshRepeats(day, now)
    expect((await openTasks()).length, day).toBeLessThanOrEqual(1)
  }
  expect(await openTasks()).toHaveLength(1)
})

test('a new name goes on the open copy, not on finished ones', async () => {
  const id = await make(daily)
  await completeTask((await openTasks())[0].id, now)
  await refreshRepeats('2026-12-08', now)
  await renameRepeat(id, '  bins  ', '2026-12-08', now)
  expect((await rule(id)).title).toBe('bins')
  expect((await copies()).map(t => [t.status, t.title]).sort()).toEqual([['done', 'trash'], ['open', 'bins']])
  await renameRepeat(id, '   ', '2026-12-08', now)
  expect((await rule(id)).title).toBe('bins')
})

test('delete takes the rule and its open copy, and restore brings both back after a refresh', async () => {
  const id = await make()
  const removed = await deleteRepeat(id, now)
  expect(await openTasks()).toEqual([])
  await refreshRepeats(today, now)
  await restoreRepeat(id, removed, today, now)
  expect((await rule(id)).deleted_at).toBeNull()
  expect(await openTasks()).toMatchObject([{ id: removed[0] }])
  expect(await copies()).toHaveLength(1)
})
